"""Reads a workbook (.xlsx) with the standard library only: each sheet's cell values and, where a cell holds one, its
formula. An .xlsx is a zip of XML parts: the workbook (sheet names), shared strings, and one part per sheet.

Decision: values are shown as stored (a number as written, a shared or inline string as text, TRUE / FALSE for a
boolean); nothing is recalculated. Large sheets are cut to MAX_ROWS rows and MAX_COLUMNS columns, and say so.
"""

import io
import re
import xml.etree.ElementTree as ET
import zipfile

from entities import Sheet

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "p": "http://schemas.openxmlformats.org/package/2006/relationships"}
MAX_ROWS = 2000
MAX_COLUMNS = 100
CELL = re.compile(r"([A-Z]+)(\d+)")


def read_workbook(data: bytes) -> list[Sheet]:
  """Every sheet of a workbook, in order."""
  with zipfile.ZipFile(io.BytesIO(data)) as book:
    # 1. The shared strings, and where each sheet's part is.
    strings = shared_strings(book)
    targets = sheet_targets(book)

    # 2. Each sheet's cells.
    sheets = []
    for name, target in targets:
      sheets.append(read_sheet(book, name, target, strings))
    return sheets


def shared_strings(book: zipfile.ZipFile) -> list[str]:
  if "xl/sharedStrings.xml" not in book.namelist():
    return []
  root = ET.fromstring(book.read("xl/sharedStrings.xml"))
  # A shared string is its text pieces joined (rich text keeps them in runs).
  return ["".join(t.text or "" for t in item.iter(f"{{{NS['m']}}}t")) for item in root.findall("m:si", NS)]


def sheet_targets(book: zipfile.ZipFile) -> list[tuple[str, str]]:
  """(sheet name, its part's path) in workbook order."""
  workbook = ET.fromstring(book.read("xl/workbook.xml"))
  relations = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
  by_id = {rel.get("Id"): rel.get("Target") for rel in relations.findall("p:Relationship", NS)}
  targets = []
  for sheet in workbook.findall("m:sheets/m:sheet", NS):
    target = by_id.get(sheet.get(f"{{{NS['r']}}}id"), "")
    target = target.lstrip("/") if target.startswith("/") else "xl/" + target
    targets.append((sheet.get("name"), target))
  return targets


def read_sheet(book: zipfile.ZipFile, name: str, target: str, strings: list[str]) -> Sheet:
  """One sheet's cell values and formulas, as a grid."""
  sheet = Sheet(name=name)
  if target not in book.namelist():
    return sheet
  root = ET.fromstring(book.read(target))
  cells: dict[tuple[int, int], tuple[str, str]] = {}
  max_row, max_col = 0, 0
  for cell in root.iter(f"{{{NS['m']}}}c"):
    # 1. Where the cell is.
    found = CELL.match(cell.get("r", ""))
    if not found:
      continue
    row, col = int(found.group(2)) - 1, column_index(found.group(1))
    if row >= MAX_ROWS or col >= MAX_COLUMNS:
      sheet.clipped = True
      continue

    # 2. Its value as stored, and its formula.
    cells[(row, col)] = (cell_value(cell, strings), cell.findtext("m:f", "", NS))
    max_row, max_col = max(max_row, row + 1), max(max_col, col + 1)

  # 3. The grid.
  sheet.rows = [["" for _ in range(max_col)] for _ in range(max_row)]
  sheet.formulas = [["" for _ in range(max_col)] for _ in range(max_row)]
  for (row, col), (value, formula) in cells.items():
    sheet.rows[row][col] = value
    sheet.formulas[row][col] = formula
  return sheet


def cell_value(cell: ET.Element, strings: list[str]) -> str:
  kind = cell.get("t")
  if kind == "inlineStr":
    return "".join(t.text or "" for t in cell.iter(f"{{{NS['m']}}}t"))
  value = cell.findtext("m:v", "", NS)
  if kind == "s" and value.isdigit() and int(value) < len(strings):
    return strings[int(value)]
  if kind == "b":
    return "TRUE" if value == "1" else "FALSE"
  return value


def column_index(letters: str) -> int:
  """A column's letters as its index from 0 (A -> 0, AA -> 26)."""
  index = 0
  for letter in letters:
    index = index * 26 + ord(letter) - ord("A") + 1
  return index - 1
