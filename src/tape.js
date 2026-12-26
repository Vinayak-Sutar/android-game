// Loads a sound file that holds many sounds one after the other.

/** Returns { buffer, lead }. lead: how much later than written the sounds are on it. */
export async function loadTape(url, mark) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const buffer = await new Promise((ok, no) => { new Off(1, 1, 44100).decodeAudioData(bytes, ok, no)?.catch?.(no); });
  // Decoders add a little silence in front, each its own amount. The tick at mark shows how much.
  const d = buffer.getChannelData(0);
  const end = buffer.sampleRate * 0.25;
  let i = 0;
  while (i < end && Math.abs(d[i]) < 0.3) i++;
  return { buffer, lead: i < end ? i / buffer.sampleRate - mark : 0 };
}
