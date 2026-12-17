// 임시 소음: 파일이 들어오면 이 재생 부분과 소음 버전을 함께 교체해요.
export async function playNoise(seconds: number): Promise<() => void> {
  const context = new AudioContext();
  let endTimer: number | undefined;
  const stop = () => {
    window.clearTimeout(endTimer);
    if (context.state !== "closed") void context.close().catch(() => {});
  };
  try {
    await context.resume();
    if (context.state !== "running") throw new Error("오디오를 재생할 수 없어요");
    const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain).connect(context.destination);
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(.075, now + .04);
    gain.gain.setValueAtTime(.075, now + seconds - .05);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    source.start(now);
    source.stop(now + seconds);
    source.onended = stop;
    endTimer = window.setTimeout(stop, seconds * 1000 + 30);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
