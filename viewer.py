#!/usr/bin/env python3
"""Run log viewer: opens the runs in the folders given, in the browser.

  python3 viewer.py FOLDER [FOLDER ...] [--port 8765]

Local only: it listens on this machine (127.0.0.1) and reads files; nothing is sent anywhere. Needs Python 3.10+
and nothing else.
"""

import argparse
import os
import sys
import threading
import webbrowser
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from run_finder import RunFinder  # pylint: disable=wrong-import-position
from server import Handler  # pylint: disable=wrong-import-position


def main() -> int:
  # 1. The folders to read runs from.
  ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
  ap.add_argument("folders", nargs="+", help="folders holding runs (searched in full)")
  ap.add_argument("--port", type=int, default=8765)
  ap.add_argument("--no-browser", action="store_true", help="do not open the browser")
  args = ap.parse_args()
  missing = [f for f in args.folders if not os.path.isdir(f)]
  if missing:
    ap.error(f"not a folder: {', '.join(missing)}")

  # 2. Serve on this machine only, and open the page.
  Handler.finder = RunFinder([os.path.abspath(f) for f in args.folders])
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
