#!/usr/bin/env python3

from __future__ import annotations

import argparse
import functools
import http.server
import socketserver
import sys
import threading
import time
import webbrowser
from pathlib import Path


DEFAULT_PORT = 8787
REPO_ROOT = Path(__file__).resolve().parent.parent
DEMO_PATH = "/implementation-example/simulation.html"


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Serve the CamPay simulation example and optionally open it in a browser.",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"Port to use for the local server. Default: {DEFAULT_PORT}",
    )
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="Host interface to bind. Default: 127.0.0.1",
    )
    parser.add_argument(
        "--no-open",
        action="store_true",
        help="Start the server without opening the browser automatically.",
    )
    return parser.parse_args()


def make_handler():
    return functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(REPO_ROOT))


def main() -> int:
    args = parse_args()
    url = f"http://{args.host}:{args.port}{DEMO_PATH}"
    handler = make_handler()

    try:
        with ReusableTCPServer((args.host, args.port), handler) as httpd:
            print(f"Serving CamPay demo from: {REPO_ROOT}")
            print(f"Open: {url}")
            print("Press Ctrl+C to stop the server.")

            if not args.no_open:
                timer = threading.Timer(0.5, lambda: webbrowser.open(url))
                timer.daemon = True
                timer.start()

            try:
                httpd.serve_forever()
            except KeyboardInterrupt:
                print("\nStopping server...")
            finally:
                httpd.server_close()
    except OSError as error:
        print(f"Unable to start the server on {args.host}:{args.port}: {error}", file=sys.stderr)
        return 1

    time.sleep(0.1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
