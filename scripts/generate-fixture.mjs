import fs from "node:fs/promises";
import path from "node:path";
export async function generateFixture(destination) {
  const rate = 22050,
    seconds = 12;
  const samples = rate * seconds;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples * 2, 40);
  const notes = [
    [48, 52, 55, 60],
    [57, 60, 64, 69],
    [53, 57, 60, 65],
    [55, 59, 62, 67],
  ];
  for (let i = 0; i < samples; i++) {
    const part = Math.min(3, Math.floor(i / rate / 3));
    const t = (i / rate) % 3;
    const envelope = Math.min(1, t * 15) * Math.min(1, (3 - t) * 15);
    let value = 0;
    for (const midi of notes[part]) {
      const hz = 440 * 2 ** ((midi - 69) / 12);
      for (let h = 1; h <= 5; h++)
        value += Math.sin(Math.PI * 2 * hz * h * t) / h ** 1.1;
    }
    value *= 0.1 * envelope;
    buffer.writeInt16LE(
      Math.round(Math.max(-0.99, Math.min(0.99, value)) * 32767),
      44 + i * 2,
    );
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, buffer);
  return destination;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  await generateFixture(
    path.resolve(process.argv[2] ?? ".local/samples/Progresión de prueba.wav"),
  );
}
