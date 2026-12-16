import assert from "node:assert/strict";

// Exercise the actual native renderer for longer than the macOS crash window.
let output = "";
const child = Bun.spawn([process.execPath, "src/index.ts", "--mock", "--pattern", "sinewave"], {
  terminal: {
    cols: 100, rows: 30,
    data(_, bytes) {
      output = (output + Buffer.from(bytes).toString()).slice(-65536);
    },
  },
});

try {
  for (let interval = 1; interval <= 12; interval++) {
    await Promise.race([child.exited, Bun.sleep(5000)]);
    assert.equal(child.exitCode, null, `Early exit at interval ${interval}: ${output.slice(-500)}`);
    assert.equal(child.signalCode, null, "Mock session crashed");
    // OpenTUI emits cursor moves for changed cells. Ignore the status row
    // and cursor visibility updates, which continue even with a frozen frame.
    const rows = new Set(Array.from(output.matchAll(/\x1b\[(\d+);\d+H/g), m => Number(m[1]))
      .filter(row => row > 0 && row < 30));
    assert(rows.size >= 5, `No moving preview at interval ${interval}`);
    output = "";
  }
  child.terminal!.write("q");
  const code = await Promise.race([child.exited, Bun.sleep(3000).then(() => "timeout")]);
  assert.equal(code, 0, "Q should exit cleanly");
  assert(output.includes("\x1b[?1049l"), "Terminal was not restored");
  console.log("Mock preview updated throughout 60 seconds and quit cleanly.");
} finally {
  if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
  child.terminal!.close();
}
