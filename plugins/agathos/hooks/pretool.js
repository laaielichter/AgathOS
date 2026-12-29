#!/usr/bin/env node
'use strict';
// AgathOS - hook of the plugin for Claude Code, before a tool runs (PreToolUse).
//
// It asks AgathOS "may I do this step?" and passes on only a "no" or an "ask first": Claude Code then refuses the step or asks the
// person. It never says "allow": a step that AgathOS finds fine goes through the permission rules of the person as if this hook were
// not there, so the hook can make nothing easier. When AgathOS cannot be reached the checks of this plugin alone are used; when those
// fail as well, the hook says nothing and the step goes on. The work is done in lib/hook.js, which knows other agents too.
require('../lib/hook').main('claude-code', { only: 'before' }).catch(() => { /* the hook must never get in the way of the work */ });
