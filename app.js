const video = document.getElementById('video');
const cameraBtn = document.getElementById('cameraBtn');
const startBtn = document.getElementById('startBtn');
const resetBtn = document.getElementById('resetBtn');
const countdownEl = document.getElementById('countdown');
const cameraMessage = document.getElementById('cameraMessage');
const shotStatus = document.getElementById('shotStatus');
const thumbs = document.getElementById('thumbs');
const backgroundInput = document.getElementById('backgroundInput');
const foregroundInput = document.getElementById('foregroundInput');
const resultCanvas = document.getElementById('resultCanvas');
const resultEmpty = document.getElementById('resultEmpty');
const shareBtn = document.getElementById('shareBtn');
const downloadBtn = document.getElementById('downloadBtn');

const ctx = resultCanvas.getContext('2d');
let stream = null;
let shots = [];
let backgroundImage = null;
let foregroundImage = null;
let finalBlob = null;
let shooting = false;

async function enableCamera() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저에서는 카메라 API를 사용할 수 없습니다. Safari에서 HTTPS 주소로 열어주세요.');
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 1920 },
        height: { ideal: 1440 }
      }
    });
    video.srcObject = stream;
    await video.play();
    cameraMessage.classList.add('hidden');
    startBtn.disabled = false;
    cameraBtn.textContent = '카메라 다시 연결';
  } catch (err) {
    cameraMessage.textContent = err.message || '카메라를 열 수 없습니다.';
    cameraMessage.classList.remove('hidden');
    startBtn.disabled = true;
  }
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function countdown(seconds = 3) {
  countdownEl.classList.remove('hidden');
  for (let n = seconds; n >= 1; n--) {
    countdownEl.textContent = String(n);
    if (navigator.vibrate) navigator.vibrate(25);
    await sleep(850);
  }
  countdownEl.textContent = '●';
  await sleep(150);
  countdownEl.classList.add('hidden');
}

function capturePortrait34() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error('카메라 영상이 아직 준비되지 않았습니다.');

  // Output is portrait width:height = 3:4, independent of camera sensor ratio.
  const outW = 900;
  const outH = 1200;
  const targetRatio = outW / outH; // 0.75

  let sx = 0, sy = 0, sw = vw, sh = vh;
  const sourceRatio = vw / vh;
  if (sourceRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }

  const c = document.createElement('canvas');
  c.width = outW; c.height = outH;
  const cctx = c.getContext('2d');
  // Mirror the saved selfie to match the live preview.
  cctx.translate(outW, 0);
  cctx.scale(-1, 1);
  cctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  return c.toDataURL('image/jpeg', 0.94);
}

async function startSequence() {
  if (shooting || !stream) return;
  shooting = true;
  shots = [];
  updateThumbs();
  compose();
  startBtn.disabled = true;
  cameraBtn.disabled = true;

  try {
    for (let i = 0; i < 4; i++) {
      shotStatus.textContent = `${i} / 4 · ${i + 1}번째 촬영 준비`;
      await countdown(3);
      shots.push(capturePortrait34());
      updateThumbs();
      shotStatus.textContent = `${shots.length} / 4`;
      if (i < 3) await sleep(850);
    }
    await compose();
  } catch (err) {
    alert(err.message || '촬영 중 오류가 발생했습니다.');
  } finally {
    shooting = false;
    startBtn.disabled = false;
    cameraBtn.disabled = false;
    startBtn.textContent = '4장 다시 촬영';
  }
}

function updateThumbs() {
  thumbs.innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const d = document.createElement('div');
    d.className = 'thumb' + (shots[i] ? '' : ' empty');
    if (shots[i]) {
      const img = document.createElement('img');
      img.src = shots[i];
      d.appendChild(img);
    } else d.textContent = i + 1;
    thumbs.appendChild(d);
  }
  shotStatus.textContent = `${shots.length} / 4`;
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 불러올 수 없습니다.')); };
    img.src = url;
  });
}

function drawCover(image, x, y, w, h) {
  const ir = image.naturalWidth / image.naturalHeight;
  const tr = w / h;
  let sx=0, sy=0, sw=image.naturalWidth, sh=image.naturalHeight;
  if (ir > tr) { sw = image.naturalHeight * tr; sx = (image.naturalWidth - sw)/2; }
  else { sh = image.naturalWidth / tr; sy = (image.naturalHeight - sh)/2; }
  ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h);
}

function imageFromDataURL(src) {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });
}

async function compose() {
  const W = resultCanvas.width, H = resultCanvas.height;
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0,0,W,H);
  if (backgroundImage) drawCover(backgroundImage, 0,0,W,H);

  // 2x2 grid. Every slot is exact portrait 3:4.
  const marginX = 72;
  const gapX = 36;
  const gapY = 38;
  const slotW = (W - marginX*2 - gapX) / 2;
  const slotH = slotW * 4/3;
  const gridH = slotH*2 + gapY;
  const top = (H - gridH) / 2;
  const positions = [
    [marginX, top], [marginX + slotW + gapX, top],
    [marginX, top + slotH + gapY], [marginX + slotW + gapX, top + slotH + gapY]
  ];

  ctx.fillStyle = 'rgba(255,255,255,.88)';
  positions.forEach(([x,y]) => ctx.fillRect(x,y,slotW,slotH));

  const imgs = await Promise.all(shots.map(imageFromDataURL));
  imgs.forEach((img, i) => {
    const [x,y] = positions[i];
    drawCover(img, x,y,slotW,slotH);
  });

  if (foregroundImage) drawCover(foregroundImage, 0,0,W,H);

  const ready = shots.length === 4;
  resultEmpty.classList.toggle('hidden', ready);
  shareBtn.disabled = !ready;
  downloadBtn.disabled = !ready;
  finalBlob = ready ? await new Promise(resolve => resultCanvas.toBlob(resolve, 'image/jpeg', .95)) : null;
}

async function chooseBackground(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  backgroundImage = await loadImageFromFile(file);
  await compose();
}
async function chooseForeground(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  foregroundImage = await loadImageFromFile(file);
  await compose();
}

async function shareResult() {
  if (!finalBlob) return;
  const file = new File([finalBlob], `PhotoCabin-${Date.now()}.jpg`, {type:'image/jpeg'});
  try {
    if (navigator.canShare?.({files:[file]})) {
      await navigator.share({files:[file], title:'PhotoCabin'});
    } else {
      downloadResult();
      alert('공유 시트를 지원하지 않아 파일로 다운로드했습니다. 사진 앱에 저장하려면 파일을 열고 공유 → 이미지 저장을 선택하세요.');
    }
  } catch (err) {
    if (err.name !== 'AbortError') alert('공유하지 못했습니다: ' + err.message);
  }
}

function downloadResult() {
  if (!finalBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(finalBlob);
  a.download = `PhotoCabin-${Date.now()}.jpg`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function resetAll() {
  shots = [];
  updateThumbs();
  startBtn.textContent = '4장 촬영 시작';
  compose();
}

cameraBtn.addEventListener('click', enableCamera);
startBtn.addEventListener('click', startSequence);
resetBtn.addEventListener('click', resetAll);
backgroundInput.addEventListener('change', chooseBackground);
foregroundInput.addEventListener('change', chooseForeground);
shareBtn.addEventListener('click', shareResult);
downloadBtn.addEventListener('click', downloadResult);

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(()=>{}));
updateThumbs();
compose();
