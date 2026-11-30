#!/usr/bin/env python3
"""Run log viewer: opens the runs in a folder, in the browser.

  python3 viewer.py [FOLDER] [--port 8765]

Without a folder, the page asks for one. Local only: it listens on this machine (127.0.0.1) and reads files;
nothing is sent anywhere. Needs Python 3.10+ and the harness repo (ple-harness) next to this folder, for its run log
reader.
"""

import argparse
import os
import sys
import threading
import webbrowser
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from run_finder import RunFinder  # pylint: disable=wrong-import-position
from run_log_source import load_reader  # pylint: disable=wrong-import-position
from server import Handler  # pylint: disable=wrong-import-position


def main() -> int:
  # 1. The folder to read runs from (optional: the page can ask for it).
  ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
  ap.add_argument("folder", nargs="?", help="the folder holding runs (searched in full)")
  ap.add_argument("--port", type=int, default=8765)
  ap.add_argument("--no-browser", action="store_true", help="do not open the browser")
  args = ap.parse_args()
  if args.folder and not os.path.isdir(args.folder):
    ap.error(f"not a folder: {args.folder}")

  # 2. The harness's run log reader must be there before anything is read.
  try:
    load_reader()
  except RuntimeError as exc:
    print(f"run log viewer: {exc}", file=sys.stderr)
    return 1

  # 3. Serve on this machine only, and open the page.
  Handler.finder = RunFinder([os.path.abspath(args.folder)] if args.folder else [])
  server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
  url = f"http://127.0.0.1:{args.port}/"
  print(f"run log viewer: {url}  (Ctrl+C to stop)")
  if not args.no_browser:
    threading.Timer(0.5, webbrowser.open, [url]).start()
  try:
    server.serve_forever()
  except KeyboardInterrupt:
    pass
  return 0


if __name__ == "__main__":
  sys.exit(main())
