export const LIN_DIALOGUES = {
  feed_start: [
    'Tunggu sebentar ya, aku ambilkan pakan buat kalian.',
    'Waktunya makan! Ayo kumpul di tepi kolam.',
    'Sebentar lagi ya, aku bawa mangkuk pakannya ke sana.'
  ],
  feed_throw: [
    'Nah, ini pakannya. Makan yang lahap ya!',
    'Silakan dinikmati, jangan berebut semuanya.',
    'Cepat banget berenangnya kalau lihat pakan!'
  ],
  inspect_water: [
    'Air kolamnya terlihat jernih hari ini.',
    'Coba aku cek sebentar kejernihan air di tepi sini.',
    'Koi-koinya sehat semua, warnanya makin cerah.'
  ],
  stretch: [
    'Wah, udara taman segar sekali. Peregangan sebentar dulu ah.',
    'Lumayan juga jalan-jalan pagi, biar badan makin rileks.',
    'Istirahat sejenak sambil tarik napas dalam di sini.'
  ],
  stroll_admire: [
    'Tenang sekali melihat ikan berenang pelan seperti ini.',
    'Angin sepoi-sepoi dan gemericik air bikin suasana adem.',
    'Teratainya mulai mekar cantik sekali hari ini.'
  ],
  talk_fish: [
    'Halo semuanya! Gimana kabar kalian hari ini?',
    'Ayo berenang ke sini, aku lagi nemenin kalian.',
    'Kalian kelihatan senang banget berenang berkelompok.'
  ],
  wildlife_greet: [
    'Wah, ada tamu kecil mampir ke taman kolam!',
    'Hai, silakan mampir. Di sini aman dan nyaman.',
    'Lucu sekali ya, taman kolam ini jadi makin hidup.'
  ],
  rain_shelter: [
    'Wah, mulai turun hujan! Aku berteduh ke gubuk dulu.',
    'Hujannya makin deras, ayo cepat masuk ke gubuk.',
    'Biar aman, aku istirahat di dalam saung dulu selama hujan.'
  ],
  gazebo_rest: [
    'Duduk sebentar di gubuk sambil menikmati suasana kolam.',
    'Teh hangat dan pemandangan kolam, paling pas buat santai.',
    'Dari saung ini semua sudut kolam kelihatan jelas.'
  ],
  night_rest: [
    'Sudah malam, lentera gubuknya hangat sekali.',
    'Waktunya istirahat tenang menemani kolam di malam hari.',
    'Suara jangkrik malam ini bikin hati terasa damai.'
  ],
  wave_user: [
    'Halo! Selamat datang di kolam taman ini.',
    'Hai! Mau sekalian kasih makan ikan bareng?',
    'Senang sekali ada yang berkunjung ke sini!'
  ],
  hop_obstacle: [
    'Hop! Lewat atas saja biar cepat.',
    'Lumayan banyak batu di tepi sini, loncat dikit ah.',
    'Hati-hati langkahnya, yuk lompat.'
  ],
  weather_clear: [
    'Akhirnya cerah lagi! Yuk keluar nikmati hangat matahari.',
    'Langitnya bersih banget, kolam kelihatan makin berkilau.',
    'Cuacanya kembali bersahabat, waktunya jalan-jalan di tepi kolam.'
  ],
  weather_windy: [
    'Wah, anginnya kencang sekali hari ini.',
    'Dengar desau pepohonannya, sejuk banget ya.',
    'Anginnya mulai bertiup kencang, pegang keseimbangan dulu.'
  ],
  weather_drizzle: [
    'Mulai gerimis tipis nih, aku jalan santai ke gubuk dulu ya.',
    'Rintik gerimisnya lembut sekali, aku berteduh pelan-pelan.',
    'Gerimis turun, enak nih duduk di gubuk sambil lihat kolam.'
  ],
  weather_storm: [
    'Badainya mulai datang, untung aku sudah aman di dalam gubuk.',
    'Petir dan hujannya deras banget, kita tunggu reda di saung ya.',
    'Tetap berteduh dulu sampai badainya benar-benar lewat.'
  ],
  weather_thunder: [
    'Astaga, suara petirnya dekat sekali!',
    'Whoa, kilatnya terang banget barusan!',
    'Kaget juga dengar gelegar petir sedekat itu.'
  ],
  night_sleep: [
    'Sudah waktunya tidur, selamat malam kolam.',
    'Aku rebahan sebentar di tikar gubuk ya. Semoga mimpinya indah.',
    'Lenteranya hangat banget, enak buat istirahat tidur.'
  ],
  wake_up: [
    'Hoam... selamat pagi! Tidurnya nyenyak sekali.',
    'Pagi yang segar, yuk lihat keadaan ikan di kolam.',
    'Sudah bangun! Waktunya merawat kolam lagi.'
  ],
  weather_umbrella: [
    'Hujan turun, aku pakai payung dulu ya sebelum keluar gubuk.',
    'Pakai payung dulu biar tidak kehujanan sambil jalan di tepi kolam.',
    'Tenang, bawa payung jadi tetap nyaman jalan di tengah hujan.'
  ],
  dance: [
    'Suasananya enak banget, joget sebentar ah!',
    'Ayo ikut senang bareng ikan-ikan di sini!',
    'Musik alamnya pas banget buat menari kecil.'
  ]
};

export class LinVoice {
  constructor({ onSubtitle } = {}) {
    this.onSubtitle = onSubtitle;
    this.enabled = true;
    this.subtitleEnabled = true;
    this.volume = 0.65;
    this.lastLineByKey = {};
    this.lastSpeakAt = 0;
    this.hideTimer = null;
    this.selectedVoice = null;
    this.synth = (typeof window !== 'undefined' && 'speechSynthesis' in window)
      ? window.speechSynthesis
      : null;

    if (this.synth) {
      this.pickVoice();
      if (typeof this.synth.addEventListener === 'function') {
        this.synth.addEventListener('voiceschanged', () => this.pickVoice());
      } else {
        this.synth.onvoiceschanged = () => this.pickVoice();
      }
    }
  }

  pickVoice() {
    if (!this.synth) return null;
    let voices = [];
    try {
      voices = this.synth.getVoices() || [];
    } catch {
      return null;
    }
    if (!voices.length) return null;
    const idVoices = voices.filter(v => /^id\b/i.test(v.lang || ''));
    const preferFemale = list => list.find(v => /gadis|damayanti|google bahasa indonesia|female|woman|perempuan|sri|putri/i.test(v.name || ''));
    this.selectedVoice = preferFemale(idVoices) || idVoices[0] || preferFemale(voices) || voices[0] || null;
    return this.selectedVoice;
  }

  setAudio(enabled, volume = 0.65) {
    this.enabled = !!enabled;
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.65));
    if (!this.enabled || this.volume <= 0.01) {
      this.cancelSpeechOnly();
    }
  }

  setSubtitleEnabled(show) {
    this.subtitleEnabled = !!show;
    if (!this.subtitleEnabled) {
      if (this.hideTimer) {
        clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
      this.onSubtitle?.('');
    }
  }

  cancelSpeechOnly() {
    if (!this.synth) return;
    try {
      this.synth.cancel();
    } catch {
      // Ignore browser speech synthesis cancellation errors.
    }
  }

  pickLine(scenarioKey) {
    const list = LIN_DIALOGUES[scenarioKey];
    if (!list || !list.length) return null;
    if (list.length === 1) return list[0];
    const prev = this.lastLineByKey[scenarioKey];
    let idx = Math.floor(Math.random() * list.length);
    if (list[idx] === prev) idx = (idx + 1) % list.length;
    this.lastLineByKey[scenarioKey] = list[idx];
    return list[idx];
  }

  scheduleHide(ms) {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.onSubtitle?.('');
    }, ms);
  }

  speak(scenarioKey, { priority = false } = {}) {
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    if (!priority && this.lastSpeakAt > 0 && now - this.lastSpeakAt < 9000) {
      return null;
    }
    const line = this.pickLine(scenarioKey);
    if (!line) return null;

    this.lastSpeakAt = now;
    const baseMs = Math.max(3200, line.length * 75 + 900);
    if (this.subtitleEnabled) {
      this.onSubtitle?.(line);
      this.scheduleHide(baseMs);
    }

    if (this.enabled && this.volume > 0.01 && this.synth && typeof SpeechSynthesisUtterance !== 'undefined') {
      if (priority) this.cancelSpeechOnly();
      try {
        if (!this.selectedVoice) this.pickVoice();
        const utt = new SpeechSynthesisUtterance(line);
        utt.lang = 'id-ID';
        if (this.selectedVoice) utt.voice = this.selectedVoice;
        utt.pitch = 1.14;
        utt.rate = 1.0;
        utt.volume = this.volume;
        utt.onend = () => { if (this.subtitleEnabled) this.scheduleHide(600); };
        utt.onerror = () => { if (this.subtitleEnabled) this.scheduleHide(1800); };
        this.synth.speak(utt);
      } catch {
        // Subtitle remains visible even if browser TTS is unavailable.
      }
    }
    return line;
  }

  clear() {
    this.cancelSpeechOnly();
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.onSubtitle?.('');
  }
}
