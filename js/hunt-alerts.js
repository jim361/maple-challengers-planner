// One audio context and one notification per transition, shared by both views.
export function huntAlerts(report) {
  let audio;
  let popup;
  const canPlay = typeof window.AudioContext === 'function';
  const canNotify = window.isSecureContext && typeof window.Notification === 'function'
    && typeof Notification.requestPermission === 'function';

  // Call in the same user gesture as Start or unmute.
  async function enableAudio() {
    if (!canPlay) return false;
    try {
      audio ??= new AudioContext();
      if (audio.state !== 'running') await audio.resume();
      return audio.state === 'running';
    } catch {
      report('소리를 재생할 수 없습니다. 브라우저의 사이트 소리 설정을 확인하세요.');
      return false;
    }
  }

  function chime() {
    if (audio?.state !== 'running') return;
    const now = audio.currentTime;
    for (const [delay, hz] of [[0, 660], [0.17, 880]]) {
      const wave = audio.createOscillator();
      const volume = audio.createGain();
      const start = now + delay;
      wave.frequency.value = hz;
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.10, start + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      wave.connect(volume).connect(audio.destination);
      wave.start(start);
      wave.stop(start + 0.3);
    }
  }

  async function ask() {
    if (!canNotify) return false;
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission() : Notification.permission;
      if (permission === 'granted') return true;
      report(permission === 'denied' ? 'PC 알림이 차단됐습니다. 사이트 설정에서 알림을 허용하세요.'
        : 'PC 알림을 켜려면 알림 권한을 허용하세요.');
    } catch {
      report('PC 알림을 켤 수 없습니다. 브라우저의 알림 설정을 확인하세요.');
    }
    return false;
  }

  function notify(title, body) {
    if (!canNotify || Notification.permission !== 'granted') return false;
    try {
      popup?.close();
      popup = new Notification(title, { body, tag: 'maple-rune', silent: true });
      popup.onclick = () => { window.focus(); popup.close(); };
      return true;
    } catch {
      report('PC 알림을 표시하지 못했습니다. 브라우저의 알림 설정을 확인하세요.');
      return false;
    }
  }
  return { canPlay, canNotify, enableAudio, chime, ask, notify, dismiss: () => popup?.close() };
}
