#!/usr/bin/env node
'use strict';
// AgathOS - hook of the plugin for Claude Code, after a tool has run (PostToolUse).
//
// What a tool brings in (a web page, a file, the answer of an MCP server, the output of a command) is looked at before the next step. When
// it holds hidden characters, an order to ignore rules or to copy an AI, or a standing order from a message board, Claude Code is told in
// words of AgathOS itself that this is data to be careful with. The text found is never repeated. It does not block or change anything.
require('../lib/hook').main('claude-code', { only: 'after' }).catch(() => { /* nothing to say */ });
