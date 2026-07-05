# Project: Swiggy Builders Club Agent

## Swiggy MCP docs (authoritative — always verify against these)
- Index:     https://mcp.swiggy.com/builders/llms.txt
- Full text: https://mcp.swiggy.com/builders/llms-full.txt
- Per-page:  append `.md` to any https://mcp.swiggy.com/builders/docs/... URL

Servers: Food (mcp.swiggy.com/food, 14 tools),
         Instamart (mcp.swiggy.com/im, 13 tools),
         Dineout (mcp.swiggy.com/dineout, 8 tools).

Before recommending any tool name, parameter, error, rate limit, or auth
flow, verify against the docs above. Never invent tool names or params.
Order-placement tools (place_food_order, checkout, book_table) trigger
REAL orders — never call them without explicit user confirmation of
items + total.