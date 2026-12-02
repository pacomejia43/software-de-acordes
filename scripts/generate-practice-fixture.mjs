import fs from "node:fs/promises";

export async function generatePracticeFixture(destination) {
  const rate = 22050;
  const samples = rate * 12;
  const wave = Buffer.alloc(44 + samples * 2);
  wave.write("RIFF", 0);
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write("WAVEfmt ", 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(rate, 24);
  wave.writeUInt32LE(rate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write("data", 36);
  wave.writeUInt32LE(samples * 2, 40);

  const harmonies = [
    [130.81, 164.81, 196],
    [164.81, 196, 246.94],
    [174.61, 220, 261.63],
    [174.61, 207.65, 261.63],
  ];
  for (let i = 0; i < samples; i++) {
    const time = i / rate;
    const section = Math.floor(time / 3);
    const envelope = Math.min(1, (time % 3) * 20, (3 - (time % 3)) * 20);
    const harmony = harmonies[section].reduce(
      (sum, hz) => sum + Math.sin(2 * Math.PI * hz * time),
      0,
    );
    const pulse = time - 0.12;
    const phase = pulse % 0.5;
    const click =
      pulse >= 0 && phase < 0.04
        ? (Math.sin(2 * Math.PI * 1540 * phase) +
            Math.sin(2 * Math.PI * 2410 * phase)) *
          0.36 *
          Math.exp(-phase * 100)
        : 0;
    wave.writeInt16LE(
      Math.round((harmony * 0.025 * envelope + click) * 32767),
      44 + i * 2,
    );
  }
  await fs.writeFile(destination, wave);
  return destination;
}
