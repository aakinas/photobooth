// Photobooth - Vanilla JS
// Handles camera, filters, capture sequence, strip generation and download

const video = document.getElementById('video');
const flash = document.getElementById('flash');
const countdownEl = document.getElementById('countdown');
const captureBtn = document.getElementById('captureBtn');
const downloadBtn = document.getElementById('downloadBtn');
const filtersEl = document.getElementById('filters');
const themesEl = document.getElementById('themes');
const stripCanvas = document.getElementById('stripCanvas');
const stripImage = document.getElementById('stripImage');
const infoEl = document.getElementById('info');

let stream = null;
let currentFilter = 'none';
let capturing = false;
let images = []; // dataURLs (max 4)
let currentTheme = 'classic';

const constraints = { video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };

async function initCamera(){
  try{
    stream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = stream;
    video.onloadedmetadata = ()=> video.play();
  }catch(err){
    console.error('Camera error',err);
    infoEl.textContent = 'Camera permission denied or no camera found. Please allow camera access.';
  }
}

// Map CSS filter strings from buttons and apply to video
function applyFilter(filterStr){
  currentFilter = filterStr === 'none' ? 'none' : filterStr;
  video.style.filter = currentFilter;
  // update active chip
  Array.from(filtersEl.querySelectorAll('.chip')).forEach(b=> b.classList.toggle('active', b.dataset.filter===filterStr));
}

// Create a short shutter sound using WebAudio
function playShutter(){
  try{
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = 800;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.13);
  }catch(e){ /* ignore */ }
}

// Flash effect
function flashOnce(){
  flash.style.opacity = '0.9';
  setTimeout(()=> flash.style.opacity = '0', 120);
}

// For manual capture we do not show a long countdown; keep a small visual flash

// Capture one frame from video, return dataURL. Crop to square center to match strip photos.
function captureFrame(){
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const side = Math.min(vw, vh);
  const sx = Math.floor((vw - side) / 2);
  const sy = Math.floor((vh - side) / 2);
  const c = document.createElement('canvas');
  c.width = side; c.height = side;
  const ctx = c.getContext('2d');
  ctx.filter = currentFilter === 'none' ? 'none' : currentFilter;
  ctx.drawImage(video, sx, sy, side, side, 0, 0, side, side);
  return c.toDataURL('image/png');
}

// Manual capture: capture single photo per click, up to 4. When 4 reached generate strip.
function captureOnce(){
  if(capturing) return;
  capturing = true;
  flashOnce(); playShutter();
  const data = captureFrame();
  images.push(data);
  infoEl.textContent = `Captured ${images.length}/4`;
  // when 4 captured, generate strip and show it
  if(images.length >= 4){
    captureBtn.disabled = true;
    infoEl.textContent = 'Captured 4 photos — generating strip...';
    generateStrip();
  }
  setTimeout(()=>{ capturing = false; }, 200);
}

// Generate vertical strip on canvas according to theme
function generateStrip(){
  if(images.length !==4){
    infoEl.textContent = 'Need 4 photos to generate a strip.';
    return;
  }
  const outW = 1200; // high-res width
  const padding = 80;
  const photoW = outW - padding*2;
  const photoH = photoW; // square photos
  const spacing = 28;
  const footerH = 160;
  const outH = padding*2 + (photoH*4) + (spacing*3) + footerH;

  stripCanvas.width = outW;
  stripCanvas.height = outH;
  const ctx = stripCanvas.getContext('2d');

  // Theme background
  if(currentTheme === 'classic'){
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0,0,outW,outH);
  }else if(currentTheme === 'wedding'){
    ctx.fillStyle = '#fff6f0'; ctx.fillRect(0,0,outW,outH);
  }else if(currentTheme === 'retro'){
    ctx.fillStyle = '#f7efe0'; ctx.fillRect(0,0,outW,outH);
  }else if(currentTheme === 'neon'){
    ctx.fillStyle = '#0b0f12'; ctx.fillRect(0,0,outW,outH);
  }

  // Decorative border for strip
  ctx.save();
  ctx.strokeStyle = currentTheme === 'neon' ? '#00fff6' : '#111';
  ctx.lineWidth = 8;
  ctx.strokeRect(18,18,outW-36,outH-36);
  ctx.restore();

  // Draw photos vertically
  const startY = padding;
  const promises = images.map(src=> new Promise(res=>{ const img = new Image(); img.onload = ()=> res(img); img.src = src; }));

  Promise.all(promises).then(imgs=>{
    imgs.forEach((img, idx)=>{
      const x = padding;
      const y = startY + idx*(photoH + spacing);

      // Crop/fit image to photoW x photoH center-crop
      const sx = 0, sy = 0, sw = img.width, sh = img.height;
      // compute scaling to cover
  // Since source images are square (captured), scale to fit
  const scale = Math.max(photoW / sw, photoH / sh);
  const dw = sw * scale, dh = sh * scale;
  const dx = x + (photoW - dw)/2, dy = y + (photoH - dh)/2;

      // Apply subtle rounded corners per theme
      ctx.save();
      const r = currentTheme === 'retro' ? 24 : 8;
      roundRect(ctx, x, y, photoW, photoH, r);
      ctx.clip();
      // apply canvas filter to match live filter
      ctx.filter = currentFilter === 'none' ? 'none' : currentFilter;
      ctx.drawImage(img, 0, 0, img.width, img.height, dx, dy, dw, dh);
      ctx.restore();

      // Photo border
      ctx.save();
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 6;
      roundRect(ctx, x, y, photoW, photoH, r); ctx.stroke();
      ctx.restore();
    });

    // Footer: theme-specific text/logo
    const footerY = startY + (photoH*4) + (spacing*3) + 20;
    ctx.save();
    // Common caption at bottom
    ctx.fillStyle = '#111'; ctx.font = '28px Playfair Display, serif';
    const caption = 'with love -S';
    // Theme-specific footer content
    if(currentTheme === 'classic'){
      const ts = new Date().toLocaleString();
      ctx.fillText(ts, padding, footerY + 40);
    }else if(currentTheme === 'wedding'){
      ctx.fillStyle = '#7b5b48'; ctx.font = '36px Playfair Display, serif';
      ctx.fillText('Sanika ♥ Event', padding, footerY + 40);
      ctx.font = '20px Montserrat, sans-serif'; ctx.fillText(new Date().toLocaleDateString(), padding, footerY + 80);
    }else if(currentTheme === 'retro'){
      ctx.fillStyle = '#6b4b3a'; ctx.font = '32px Playfair Display, serif';
      ctx.fillText('Polaroid', padding, footerY + 40);
      addFilmGrain(ctx, outW, outH);
    }else if(currentTheme === 'neon'){
      ctx.fillStyle = '#39ffdc'; ctx.font = 'bold 32px Montserrat, sans-serif';
      ctx.fillText('NEON PARTY', padding, footerY + 40);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(57,255,220,0.08)'; ctx.lineWidth = 30;
      roundRect(ctx, 30, 30, outW-60, outH-60, 18); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    // Draw caption aligned right bottom
    ctx.fillStyle = '#111'; ctx.font = '20px Montserrat, sans-serif';
    const textWidth = ctx.measureText(caption).width;
    ctx.fillText(caption, outW - padding - textWidth, footerY + 40);
    ctx.restore();

    // Update preview image
    const dataURL = stripCanvas.toDataURL('image/png');
    stripImage.src = dataURL;
    stripImage.hidden = false;
    stripCanvas.hidden = true;
    downloadBtn.disabled = false;
    infoEl.textContent = 'Preview ready — download when happy.';
    // Show strip centered in UI
    document.body.classList.add('show-strip');
  });
}

function roundRect(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function addFilmGrain(ctx, w, h){
  const noise = ctx.createImageData(w, h);
  for(let i=0;i<noise.data.length;i+=4){
    const v = 200 + (Math.random()*55|0);
    noise.data[i]=v;noise.data[i+1]=v;noise.data[i+2]=v;noise.data[i+3]=20; // low alpha
  }
  ctx.putImageData(noise,0,0);
}

// Download the canvas as PNG
function downloadStrip(){
  const link = document.createElement('a');
  link.download = 'photobooth-strip.png';
  link.href = stripCanvas.toDataURL('image/png');
  link.click();
}

// Event wiring
filtersEl.addEventListener('click', e=>{
  const btn = e.target.closest('button'); if(!btn) return;
  const f = btn.dataset.filter || 'none'; applyFilter(f);
});

captureBtn.addEventListener('click', ()=>{
  if(!stream){ infoEl.textContent='Camera not initialized or permission denied.'; return; }
  // hide previous strip until we complete 4 captures
  document.body.classList.remove('show-strip');
  captureOnce();
});

downloadBtn.addEventListener('click', ()=>{
  // expose canvas if preview is only an image
  // draw image back to canvas to ensure full size
  // stripCanvas already contains generated content
  downloadStrip();
});

themesEl.addEventListener('click', e=>{
  const card = e.target.closest('.theme-card'); if(!card) return;
  currentTheme = card.dataset.theme;
  Array.from(themesEl.querySelectorAll('.theme-card')).forEach(c=>c.classList.toggle('selected', c===card));
  if(images.length===4){ generateStrip(); }
});

// Initialize
initCamera();

// Accessibility: pause camera when page hidden
document.addEventListener('visibilitychange', ()=>{
  if(document.hidden){
    if(stream){ stream.getTracks().forEach(t=>t.enabled=false); }
  }else{
    if(stream){ stream.getTracks().forEach(t=>t.enabled=true); }
  }
});

// Expose helper for debugging
window._photobooth = { generateStrip, images };
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js");
}
