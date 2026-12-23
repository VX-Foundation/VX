const name = process.argv[2] ?? 'unknown';
const iterations = 100_000;
const started = performance.now();
let checksum = 0;
for (let index = 0; index < iterations; index += 1) checksum = (checksum + ((index * 31) ^ name.length)) >>> 0;
const durationMs = Number((performance.now() - started).toFixed(3));
console.log(JSON.stringify({ benchmark: name, iterations, checksum, durationMs }));
