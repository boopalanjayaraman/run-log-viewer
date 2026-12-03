"""Offline tests of the run data pages (plan, working memory, files) and of the size fixes, on synthetic data: a run
log written with the harness's writer, a small memory.db next to it, and a run folder with a workbook and a zip.

Run: python3 -m unittest discover -s tests -t .   (from the run-log-viewer folder)
"""

import asyncio
import importlib
import io
import os
import sqlite3
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# pylint: disable=wrong-import-position
from call_view import call_detail
from memory_db import browse, list_tables, run_query
from memory_documents import document_detail, find_in_document, geometry
from memory_records import record_detail
from plan_view import plan_data
from run_data import memory_path, run_data_info
from run_files import file_tree, preview, read_bytes
from run_log_source import load_reader, read_run_log
from tests.test_viewer import FileSession

load_reader()
writer = importlib.import_module("runlog.writer")
records = importlib.import_module("runlog.entities")

PAGE = "1.3 Order of precedence.\nWhere project documents differ, the following\norder governs: this standard first."
SCHEMA = """
CREATE TABLE documents (id INTEGER PRIMARY KEY, path TEXT, kind TEXT, size INTEGER, title TEXT, status TEXT,
  pages INTEGER, extraction TEXT, intake_flag TEXT, rank INTEGER, basis TEXT);
CREATE TABLE pages (id INTEGER PRIMARY KEY, document_id INTEGER, location TEXT, heading TEXT, text TEXT);
CREATE TABLE doc_tables (id INTEGER PRIMARY KEY, document_id INTEGER, location TEXT, title TEXT, rows TEXT, formulas TEXT);
CREATE TABLE geometry (id INTEGER PRIMARY KEY, document_id INTEGER, kind TEXT, layer TEXT, coordinates TEXT, attributes TEXT);
CREATE TABLE records (row INTEGER PRIMARY KEY, id TEXT, kind TEXT, version INTEGER, current INTEGER, work_item TEXT,
  status TEXT, source_document TEXT, source_page TEXT, clause TEXT, quote TEXT, quote_checked INTEGER, wording TEXT,
  fields TEXT);
CREATE VIEW requirements AS SELECT * FROM records WHERE kind = 'requirement';
CREATE TABLE plan_items (id TEXT, seq INTEGER, text TEXT, status TEXT, priority INTEGER, depends_on TEXT, work_item TEXT,
  note TEXT, kind TEXT, serves TEXT, steps TEXT, inputs TEXT, outputs TEXT, criteria TEXT, round INTEGER, step INTEGER);
CREATE TABLE actions (id INTEGER PRIMARY KEY, step INTEGER, call_id TEXT, tool TEXT, inputs_short TEXT, outcome TEXT,
  artifact_path TEXT, duration_s REAL);
CREATE TABLE errors (id INTEGER PRIMARY KEY, step INTEGER, tool TEXT, key TEXT, message TEXT, status TEXT, resolution TEXT);
CREATE VIRTUAL TABLE pages_fts USING fts5(heading, text);
"""


def write_memory(path: str) -> None:
  """A small memory.db: two documents (a standard and a drawing), a record in two versions, plan items, activity."""
  db = sqlite3.connect(path)
  db.executescript(SCHEMA)
  db.execute("INSERT INTO documents VALUES (1, 'task/std.pdf', 'pdf', 9000, 'Design Standard', 'governing', 2, 'ok', "
             "'', 1, '{\"document\": \"task/std.pdf\", \"page\": \"1\", \"clause\": \"1.3\", \"quote\": \"this standard first\"}')")
  db.execute("INSERT INTO documents VALUES (2, 'task/site.dxf', 'dxf', 5000, 'file', 'unknown', 1, 'ok', '', NULL, NULL)")
  db.execute("INSERT INTO pages VALUES (1, 1, 'p1', '1.3 Order', ?)", (PAGE,))
  db.execute("INSERT INTO pages VALUES (2, 1, 'p2', 'Cover', 'Minimum cover 30 in under roads.')")
  db.execute("INSERT INTO pages_fts (heading, text) VALUES ('1.3 Order', ?)", (PAGE,))
  db.execute("INSERT INTO geometry VALUES (1, 2, 'LINE', 'ROAD', '[[0, 0], [10, 0]]', '{}')")
  db.execute("INSERT INTO geometry VALUES (2, 2, 'TEXT', 'ANNO', '[[5, 5]]', '{\"text\": \"STA 12+50\"}')")
  quote = "Where project documents differ, the following order governs"
  db.execute("INSERT INTO records VALUES (1, 'req-1', 'requirement', 1, 0, 'C01', 'open', 'task/std.pdf', '2', '1.3', "
             "?, 0, 'Order of precedence', '{}')", (quote,))
  db.execute("INSERT INTO records VALUES (2, 'req-1', 'requirement', 2, 1, 'C01', 'open', 'task/std.pdf', '1', '1.3', "
             "?, 1, 'Order of precedence', '{}')", (quote,))
  db.execute("INSERT INTO plan_items VALUES ('plan-1', 1, 'Settle precedence', 'done', 100, '[]', '', '', 'work', "
             "'[\"precedence\"]', '[\"search\", \"record\"]', '[]', '[]', '[\"every document marked\"]', 0, 3)")
  db.execute("INSERT INTO actions VALUES (1, 1, 'c1', 'read', '{\"path\": \"task.md\"}', 'ok', '', 0.1)")
  db.execute("INSERT INTO errors VALUES (1, 1, 'read', 'read', 'no such file', 'open', '')")
  db.commit()
  db.close()


def write_run(folder: str) -> str:
  """A one-call run log with content: an assistant message carrying thinking, a tool call with empty inputs."""
  switch = os.path.join(folder, "switch")
  with open(switch, "w", encoding="utf8") as f:
    f.write("{}")
  log = writer.RunLog(FileSession(), folder, switch)

  async def go():
    await log.start(records.RunStart(time="2026-12-03T10:00:00+00:00", task="demo", harness="test", model="m"))
    messages = [{"role": "system", "content": "s" * 300},
                {"role": "assistant", "content": "a" * 100, "reasoning_content": "t" * 200}]
    call = records.ModelCall(call_id="c1", seq=0, role="loop", purpose="loop step 1", start_time="", end_time="",
                             duration_s=1.0, input_tokens=200, cached_tokens=0, output_tokens=10, thinking_tokens=0,
                             cost_usd=0.01, retries=0, outcome="ok", reply={"text": "ok"})
    await log.model_call(call, messages=messages)
    await log.tool_call(records.ToolCall(call_id="c1", tool_call_id="t1", tool="check", outcome="ok", result_chars=5,
                                         returned_chars=5, artifact_path="", duration_s=0.1, inputs={}),
                        returned_message={"role": "tool", "tool_call_id": "t1", "content": "fine."})
    await log.end(records.RunEnd(time="t", outcome="finished", calls=0, input_tokens=0, cached_tokens=0,
                                 output_tokens=0, thinking_tokens=0, cost_usd=0.0))

  asyncio.run(go())
  write_memory(os.path.join(folder, f"{log.run_id}.memory.db"))
  return log.path


def workbook_bytes() -> bytes:
  """A one-sheet .xlsx: A1 a shared string, B1 a number, C1 a formula."""
  parts = {
      "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                         'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                         '<sheets><sheet name="Items" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                    '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/sharedStrings.xml": '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>C01</t></si></sst>',
      "xl/worksheets/sheet1.xml": '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
                                  '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>500</v></c>'
                                  '<c r="C1"><f>B1*2</f><v>1000</v></c></row></sheetData></worksheet>'}
  buffer = io.BytesIO()
  with zipfile.ZipFile(buffer, "w") as book:
    for name, text in parts.items():
      book.writestr(name, text)
  return buffer.getvalue()


class RunDataTest(unittest.TestCase):

  def setUp(self):
    self.folder = tempfile.mkdtemp()
    self.run = read_run_log(write_run(self.folder))
    self.memory = memory_path(self.run)

  def test_the_memory_copy_is_found_and_counted(self):
    info = run_data_info(self.run)
    self.assertEqual((info.counts["documents"], info.counts["records"], info.counts["plan items"]), (2, 1, 1))
    self.assertTrue(any("scripts' folder" in m for m in info.missing))

  def test_table_row_counts_match_a_direct_query(self):
    db = sqlite3.connect(self.memory)
    for table in list_tables(self.memory):
      self.assertEqual(table.rows, db.execute(f'SELECT COUNT(*) FROM "{table.name}"').fetchone()[0])
    self.assertIn("view", {t.type for t in list_tables(self.memory)})

  def test_a_table_is_sorted_filtered_and_searched(self):
    page = browse(self.memory, "records", 0, 50, "version", True, {"kind": "requ"}, "precedence")
    self.assertEqual((page.total, page.rows[0][page.columns.index("version")]), (2, 2))
    with self.assertRaises(ValueError):
      browse(self.memory, 'records" ; DROP TABLE records; --', 0, 50)

  def test_only_reading_queries_run(self):
    self.assertEqual(run_query(self.memory, "SELECT COUNT(*) AS n FROM pages", 0, 50).rows, [[2]])
    for statement in ("DELETE FROM errors", "WITH x AS (SELECT 1) DELETE FROM errors", "SELECT load_extension('x')",
                      "ATTACH DATABASE 'x.db' AS x", "PRAGMA writable_schema = 1", "SELECT 1; DELETE FROM errors"):
      with self.assertRaises(ValueError):
        run_query(self.memory, statement, 0, 50)
    self.assertEqual(sqlite3.connect(self.memory).execute("SELECT COUNT(*) FROM errors").fetchone()[0], 1)

  def test_a_quote_is_highlighted_on_its_page_or_reported_missing(self):
    # The current version cites p1, where the quote is (across a line break); version 1 cites p2, where it is not.
    found = record_detail(self.memory, "req-1", None)
    self.assertTrue(found.quote_found)
    self.assertEqual([p[0] for p in found.page_parts], [False, True, False])
    self.assertEqual(found.versions[1].changed, ["source_page", "quote_checked"])
    missing = record_detail(self.memory, "req-1", 1)
    self.assertFalse(missing.quote_found)
    self.assertEqual(missing.found_on, ["p1"])

  def test_documents_precedence_pages_and_geometry(self):
    detail = document_detail(self.memory, 1)
    self.assertEqual((detail.basis["clause"], detail.basis_document_id, detail.counts["pages"]), ("1.3", 1, 2))
    self.assertEqual(find_in_document(self.memory, 1, "cover").positions, [1])
    drawing = geometry(self.memory, 2)
    self.assertEqual(({l.name for l in drawing.layers}, drawing.entities[1]["text"]), ({"ROAD", "ANNO"}, "STA 12+50"))

  def test_the_plan_at_run_end_comes_from_memory(self):
    plan = plan_data(self.run, self.memory)
    item = plan.snapshots[0].items[0]
    self.assertEqual((len(plan.snapshots), item.id, item.steps, plan.snapshots[0].approach), (1, "plan-1", ["search", "record"], None))
    self.assertTrue(any("plan records" in m for m in plan.missing))

  def test_files_show_in_the_page_and_download_byte_for_byte(self):
    # 1. A workbook and a zip holding it, in the run folder.
    data = workbook_bytes()
    with open(os.path.join(self.folder, "costs.xlsx"), "wb") as f:
      f.write(data)
    with zipfile.ZipFile(os.path.join(self.folder, "submission.zip"), "w") as archive:
      archive.writestr("costs.xlsx", data)

    # 2. Listed, shown, downloaded as they are; paths outside the run folder refused.
    self.assertIn("costs.xlsx", [c.name for c in file_tree(self.folder).children])
    sheet = preview(self.folder, "costs.xlsx").sheets[0]
    self.assertEqual((sheet.name, sheet.rows[0], sheet.formulas[0][2]), ("Items", ["C01", "500", "1000"], "B1*2"))
    self.assertEqual(preview(self.folder, "submission.zip").members, [["costs.xlsx", len(data)]])
    self.assertEqual(preview(self.folder, "submission.zip!costs.xlsx").sheets[0].name, "Items")
    self.assertEqual(read_bytes(self.folder, "costs.xlsx"), data)
    with self.assertRaises(ValueError):
      read_bytes(self.folder, "../../etc/hosts")

  def test_sizes_count_thinking_and_use_the_runs_own_ratio(self):
    # 300 + 100 + 200 characters (thinking included) over 200 logged tokens: 3 characters per token.
    self.assertAlmostEqual(self.run.chars_per_token, 3.0)
    detail = call_detail(self.run, 1)
    self.assertEqual((detail.messages[1].chars, detail.size.approx_tokens, detail.size.thinking_chars), (300, 200, 200))

  def test_empty_tool_inputs_are_logged_inputs(self):
    self.assertEqual(self.run.tools[0].arguments, {})


if __name__ == "__main__":
  unittest.main()
