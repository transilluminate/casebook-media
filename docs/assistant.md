# Letting an assistant drive

[Back to the start](../README.md)

Claude, or any assistant that speaks [MCP](https://modelcontextprotocol.io), can do what you can here: open an item, look at it, trace and draw, group and combine, move and crop, write the words, find beats, find an ECG or a clip and add it, and go back over it. It works the page you have open, so you see each change as it's made, and Undo takes it back.

1. Start Casebook Media and open it in a browser. The assistant works the window you looked at last.
2. Open Claude Code in this folder and say yes to `casebook-media`. From any other folder, tell it once:

       claude mcp add --transport http casebook-media http://127.0.0.1:4748/mcp

3. Ask: "open the chest X-ray and point out the trachea".

**Four things it can't do**, because they're for a person: delete something from the library, say a picture you bring in has nothing that identifies a patient, redact for good, and sign marks off as checked. It can get a picture or a redaction ready for you. Whatever it draws carries its name, and it's told to wait if you're in the middle of typing.

Only programs on this computer can reach that address; other websites can't. An assistant that looks at a picture sends it to whoever runs the assistant, so the same rule holds as for adding one: nothing that identifies a patient.

The page also offers the same tools to a browser's own assistant, by [WebMCP](https://developer.chrome.com/docs/ai/webmcp). Chrome is still trying that out: it needs `chrome://flags/#enable-webmcp-testing` for now.

The tools are listed in `app/tools.ts`, and done in `app/drive.ts`.
