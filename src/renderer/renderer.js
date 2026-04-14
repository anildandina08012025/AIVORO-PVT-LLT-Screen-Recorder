let selectedSource = null;
let sourceStream = null;
let micStream = null;
let mixedStream = null;
let mediaRecorder = null;
let chunks = [];
let timerInterval = null;
let elapsed = 0;

const presetMap = {
  low: { width: 854, height: 480, fps: 24, bitrateMbps: 2 },
  balanced: { width: 1280, height: 720, fps: 30, bitrateMbps: 5 },
  high: { width: 1920, height: 1080, fps: 60, bitrateMbps: 10 },
  ultra: { width: 2560, height: 1440, fps: 60, bitrateMbps: 16 }
};

const ui = {
  sources: document.getElementById('sources'),
  sourceCardTpl: document.getElementById('sourceCardTpl'),
  overlay: document.getElementById('overlayText'),
  preview: document.getElementById('preview'),
  statusText: document.getElementById('statusText'),
  statusPulse: document.getElementById('statusPulse'),
  timer: document.getElementById('timer'),
  preset: document.getElementById('preset'),
  width: document.getElementById('width'),
  height: document.getElementById('height'),
  fps: document.getElementById('fps'),
  bitrate: document.getElementById('bitrate'),
  customControls: document.getElementById('customControls'),
  captureSystemAudio: document.getElementById('captureSystemAudio'),
  captureMic: document.getElementById('captureMic'),
  countdownEnabled: document.getElementById('countdownEnabled'),
  refreshSources: document.getElementById('refreshSources'),
  startBtn: document.getElementById('startBtn'),
  pauseBtn: document.getElementById('pauseBtn'),
  stopBtn: document.getElementById('stopBtn')
};

function setStatus(text, isRecording = false) {
  ui.statusText.textContent = text;
  ui.statusPulse.classList.toggle('recording', isRecording);
}

function formatTime(totalSeconds) {
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const s = String(totalSeconds % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function applyPreset() {
  const preset = ui.preset.value;
  const isCustom = preset === 'custom';
  ui.customControls.style.opacity = isCustom ? '1' : '0.75';

  if (!isCustom && presetMap[preset]) {
    const cfg = presetMap[preset];
    ui.width.value = cfg.width;
    ui.height.value = cfg.height;
    ui.fps.value = cfg.fps;
    ui.bitrate.value = cfg.bitrateMbps;
  }
}

function getConfig() {
  return {
    width: Number(ui.width.value || 1280),
    height: Number(ui.height.value || 720),
    fps: Number(ui.fps.value || 30),
    bitrate: Number(ui.bitrate.value || 5) * 1_000_000
  };
}

async function loadSources() {
  const sources = await window.recorderAPI.listSources();
  ui.sources.innerHTML = '';

  for (const source of sources) {
    const node = ui.sourceCardTpl.content.firstElementChild.cloneNode(true);
    node.dataset.sourceId = source.id;
    node.querySelector('.thumb').src = source.thumbnail || '';
    node.querySelector('.source-name').textContent = source.name;
    node.querySelector('.source-id').textContent = source.id;

    node.addEventListener('click', async () => {
      await selectSource(source, node);
    });

    ui.sources.appendChild(node);
  }

  if (sources.length > 0) {
    const firstCard = ui.sources.firstElementChild;
    await selectSource(sources[0], firstCard);
  } else {
    setStatus('No capture source found');
  }
}

async function selectSource(source, card) {
  selectedSource = source;
  for (const c of ui.sources.querySelectorAll('.source-card')) {
    c.classList.remove('selected');
  }
  if (card) card.classList.add('selected');

  if (sourceStream) {
    sourceStream.getTracks().forEach((t) => t.stop());
  }

  const cfg = getConfig();
  const constraints = {
    audio: ui.captureSystemAudio.checked
      ? {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: source.id
          }
        }
      : false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: source.id,
        maxWidth: cfg.width,
        maxHeight: cfg.height,
        maxFrameRate: cfg.fps
      }
    }
  };

  sourceStream = await navigator.mediaDevices.getUserMedia(constraints);
  ui.preview.srcObject = sourceStream;
  ui.overlay.style.display = 'none';
  setStatus(`Selected: ${source.name}`);
}

async function buildMixedStream() {
  if (!selectedSource) {
    throw new Error('Select a source first.');
  }

  const cfg = getConfig();
  const desktopConstraints = {
    audio: ui.captureSystemAudio.checked
      ? {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: selectedSource.id
          }
        }
      : false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: selectedSource.id,
        maxWidth: cfg.width,
        maxHeight: cfg.height,
        maxFrameRate: cfg.fps
      }
    }
  };

  sourceStream = await navigator.mediaDevices.getUserMedia(desktopConstraints);

  const tracks = [...sourceStream.getVideoTracks()];
  const audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();
  let hasAudio = false;

  if (ui.captureSystemAudio.checked) {
    const systemTrack = sourceStream.getAudioTracks()[0];
    if (systemTrack) {
      const systemAudioStream = new MediaStream([systemTrack]);
      const systemNode = audioContext.createMediaStreamSource(systemAudioStream);
      systemNode.connect(destination);
      hasAudio = true;
    }
  }

  if (ui.captureMic.checked) {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });

    const micNode = audioContext.createMediaStreamSource(micStream);
    micNode.connect(destination);
    hasAudio = true;
  }

  if (hasAudio) {
    const mixedTrack = destination.stream.getAudioTracks()[0];
    if (mixedTrack) tracks.push(mixedTrack);
  }

  mixedStream = new MediaStream(tracks);
  ui.preview.srcObject = mixedStream;
}

function startTimer() {
  clearInterval(timerInterval);
  elapsed = 0;
  ui.timer.textContent = formatTime(elapsed);
  timerInterval = setInterval(() => {
    elapsed += 1;
    ui.timer.textContent = formatTime(elapsed);
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
}

async function maybeCountdown() {
  if (!ui.countdownEnabled.checked) return;

  for (let i = 3; i > 0; i -= 1) {
    setStatus(`Starting in ${i}...`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

async function startRecording() {
  try {
    ui.startBtn.disabled = true;
    setStatus('Preparing stream...');

    await maybeCountdown();
    await buildMixedStream();

    const cfg = getConfig();
    let mimeType = 'video/webm;codecs=vp9,opus';
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = 'video/webm;codecs=vp8,opus';
    }
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = 'video/webm';
    }

    mediaRecorder = new MediaRecorder(mixedStream, {
      mimeType,
      videoBitsPerSecond: cfg.bitrate
    });

    chunks = [];

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    mediaRecorder.onstart = () => {
      setStatus('Recording', true);
      startTimer();
      ui.pauseBtn.disabled = false;
      ui.stopBtn.disabled = false;
      ui.refreshSources.disabled = true;
      ui.preset.disabled = true;
      ui.captureMic.disabled = true;
      ui.captureSystemAudio.disabled = true;
      ui.countdownEnabled.disabled = true;
    };

    mediaRecorder.onpause = () => {
      setStatus('Paused');
      ui.pauseBtn.textContent = 'Resume';
    };

    mediaRecorder.onresume = () => {
      setStatus('Recording', true);
      ui.pauseBtn.textContent = 'Pause';
    };

    mediaRecorder.onstop = async () => {
      try {
        await saveRecording();
      } catch (error) {
        setStatus(`MP4 conversion failed: ${error.message}`);
      } finally {
        cleanupAfterRecording();
      }
    };

    mediaRecorder.start(250);
  } catch (error) {
    setStatus(`Error: ${error.message}`);
    ui.startBtn.disabled = false;
  }
}

function togglePause() {
  if (!mediaRecorder) return;

  if (mediaRecorder.state === 'recording') {
    mediaRecorder.pause();
  } else if (mediaRecorder.state === 'paused') {
    mediaRecorder.resume();
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    setStatus('Finalizing video...');
    mediaRecorder.stop();
  }
}

async function saveRecording() {
  const blob = new Blob(chunks, { type: 'video/webm' });
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
  const suggested = `screen_recording_${stamp}.mp4`;

  const { canceled, filePath } = await window.recorderAPI.chooseSavePath(suggested);
  if (canceled || !filePath) {
    setStatus('Recording captured but not saved');
    return;
  }

  const baseOutputPath = filePath.replace(/\.(mp4|webm)$/i, '');
  const normalizedMp4Path = `${baseOutputPath}.mp4`;
  const webmPath = normalizedMp4Path.replace(/\.mp4$/i, '.webm');

  const arrayBuffer = await blob.arrayBuffer();
  const bytes = Array.from(new Uint8Array(arrayBuffer));
  await window.recorderAPI.writeBytes(webmPath, bytes);
  setStatus('Converting to MP4...');
  await window.recorderAPI.convertWebmToMp4(webmPath, normalizedMp4Path);
  setStatus(`Saved MP4: ${normalizedMp4Path}`);
}

function stopTracks(stream) {
  if (!stream) return;
  stream.getTracks().forEach((t) => t.stop());
}

function cleanupAfterRecording() {
  stopTimer();
  stopTracks(sourceStream);
  stopTracks(micStream);
  stopTracks(mixedStream);

  sourceStream = null;
  micStream = null;
  mixedStream = null;
  mediaRecorder = null;

  ui.startBtn.disabled = false;
  ui.pauseBtn.disabled = true;
  ui.stopBtn.disabled = true;
  ui.pauseBtn.textContent = 'Pause';
  ui.refreshSources.disabled = false;
  ui.preset.disabled = false;
  ui.captureMic.disabled = false;
  ui.captureSystemAudio.disabled = false;
  ui.countdownEnabled.disabled = false;
  ui.timer.textContent = '00:00:00';
  ui.statusPulse.classList.remove('recording');
}

ui.preset.addEventListener('change', async () => {
  applyPreset();
  if (selectedSource) {
    const selectedCard = ui.sources.querySelector('.source-card.selected');
    await selectSource(selectedSource, selectedCard);
  }
});

ui.refreshSources.addEventListener('click', loadSources);
ui.startBtn.addEventListener('click', startRecording);
ui.pauseBtn.addEventListener('click', togglePause);
ui.stopBtn.addEventListener('click', stopRecording);
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 's' && !ui.stopBtn.disabled) {
    event.preventDefault();
    stopRecording();
  }
});

applyPreset();
loadSources().catch((error) => {
  setStatus(`Initialization failed: ${error.message}`);
});
