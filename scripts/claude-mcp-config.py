#!/usr/bin/env python3
"""Translate the enabled slot MCP definitions; never expose credentials on stdout."""
import json
import os
from pathlib import Path
import sys
import tomllib

source, destination = map(Path, sys.argv[1:])
config = tomllib.loads(source.read_text()) if source.is_file() else {}
servers = {}
for name, spec in config.get("mcp_servers", {}).items():
    if spec.get("enabled", True) is False:
        continue
    if spec.get("command"):
        args = spec.get("args", [])
        if name == "serena":
            args = [arg.replace("--context=codex", "--context=claude-code") for arg in args]
        servers[name] = {"command": spec["command"], "args": args, "env": spec.get("env", {})}
    elif spec.get("url"):
        headers = dict(spec.get("http_headers", {}))
        for header, variable in spec.get("env_http_headers", {}).items():
            if os.environ.get(variable):
                headers[header] = os.environ[variable]
        if os.environ.get(spec.get("bearer_token_env_var", "")):
            headers["Authorization"] = "Bearer " + os.environ[spec["bearer_token_env_var"]]
        servers[name] = {"type": "http", "url": spec["url"], "headers": headers}

with destination.open("w") as output:
    os.chmod(destination, 0o600)
    json.dump({"mcpServers": servers}, output)
