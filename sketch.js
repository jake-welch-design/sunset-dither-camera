const PALETTE = [
  { hex: "#020b1a", rgb: [2, 11, 26] },
  { hex: "#401d11", rgb: [64, 29, 17] },
  { hex: "#b45d40", rgb: [180, 93, 64] },
  { hex: "#dd723c", rgb: [221, 114, 60] },
  { hex: "#ff9641", rgb: [255, 150, 65] },
  { hex: "#dcb697", rgb: [220, 182, 151] },
  { hex: "#9ba5ae", rgb: [155, 165, 174] },
  { hex: "#3e5879", rgb: [62, 88, 121] }
];

let video;
let ditheredImage;
let showDithered = true;
let pixelSize = 1;
let flashAlpha = 0;
let currentPixelDensity = 1;
let minPixelDensity = 0.1;
let maxPixelDensity = 1.5;
let needsResize = false;
let cameraFacingMode = 'user';

function setup() {
  const isMobile = window.innerWidth <= 600;
  if (isMobile) {
    const canvasWidth = window.innerWidth;
    const canvasHeight = (canvasWidth / 600) * 800; 
    createCanvas(canvasWidth, canvasHeight);
  } else {
    createCanvas(600, 800);
  }
  
  noSmooth();
  
  const container = document.querySelector('body');
  const canvases = document.querySelectorAll('canvas');
  const canvas = canvases[canvases.length - 1];
  
  if (isMobile) {
    canvas.style.margin = 'auto';
    canvas.style.display = 'block';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.justifyContent = 'center';
    container.style.alignItems = 'center';
    container.style.height = '100vh';
  } else {
    canvas.style.margin = 'auto';
    canvas.style.display = 'block';
    container.style.display = 'flex';
    container.style.justifyContent = 'center';
    container.style.alignItems = 'center';
    container.style.height = '100vh';
    container.style.paddingTop = '100px';
    container.style.paddingBottom = '100px';
    container.style.boxSizing = 'border-box';
  }
  
  if (isMobile) {
    video = createCapture({
      audio: false,
      video: {
        facingMode: {
          exact: cameraFacingMode
        }
      }
    });
  } else {
    video = createCapture(VIDEO);
  }
  video.hide();
  
  const shutterButton = document.getElementById('shutter-button');
  shutterButton.addEventListener('click', captureImage);
  
  const flipButton = document.getElementById('flip-button');
  flipButton.addEventListener('click', flipCamera);
  
  const sizeSlider = document.getElementById('size-slider');
  sizeSlider.min = minPixelDensity;
  sizeSlider.max = maxPixelDensity;
  
  sizeSlider.value = 1;
  
  const updateResolution = (e) => {
    const multiplier = parseFloat(e.target.value);
    currentPixelDensity = multiplier;
    needsResize = true;
  };
  
  sizeSlider.addEventListener('input', updateResolution);
  sizeSlider.addEventListener('change', updateResolution);
}

function captureImage() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const filename = `${year}-${month}-${day}_img${hours}${minutes}${seconds}`;
  
  saveCanvas(filename, 'png');
  flashAlpha = 255;
}

function flipCamera() {
  if (cameraFacingMode === 'user') {
    cameraFacingMode = 'environment';
  } else {
    cameraFacingMode = 'user';
  }
  
  if (video && video.elt && video.elt.srcObject) {
    video.elt.srcObject.getTracks().forEach(track => track.stop());
  }
  video.remove();
  
  video = createCapture({
    audio: false,
    video: {
      facingMode: {
        exact: cameraFacingMode
      }
    }
  });
  video.hide();
}

function draw() {
  background(0);
  
  if (!video || !video.elt || !video.elt.readyState || video.elt.readyState !== 4) {
    return;
  }
  
  const canvasAspect = width / height;
  const videoAspect = video.width / video.height;
  
  let drawWidth = width;
  let drawHeight = height;
  let drawX = 0;
  let drawY = 0;
  
  if (videoAspect > canvasAspect) {
    drawWidth = height * videoAspect;
    drawX = -(drawWidth - width) / 2;
  } else {
    drawHeight = width / videoAspect;
    drawY = -(drawHeight - height) / 2;
  }
  
  if (cameraFacingMode === 'user') {
    push();
    translate(width, 0);
    scale(-1, 1);
    if (showDithered) {
      ditheredImage = applyFloydSteinbergDither();
      image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
    } else {
      image(video, drawX, drawY, drawWidth, drawHeight);
    }
    pop();
  } else {
    if (showDithered) {
      ditheredImage = applyFloydSteinbergDither();
      image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
    } else {
      image(video, drawX, drawY, drawWidth, drawHeight);
    }
  }
  
  if (flashAlpha > 0) {
    fill(220, 182, 151, flashAlpha);
    rect(0, 0, width, height);
    flashAlpha *= 0.5; 
  }
  
  const resolutionDisplay = document.getElementById('resolution-display');
  resolutionDisplay.textContent = currentPixelDensity.toFixed(1) + 'x';
}
function findClosestColor(r, g, b) {
  let closestColor = PALETTE[0];
  let closestDistance = Infinity;
  
  for (let color of PALETTE) {
    const [cr, cg, cb] = color.rgb;
    const distance = Math.pow(r - cr, 2) + Math.pow(g - cg, 2) + Math.pow(b - cb, 2);
    
    if (distance < closestDistance) {
      closestDistance = distance;
      closestColor = color;
    }
  }
  
  return closestColor;
}

function applyFloydSteinbergDither() {
  const scaleFactor = currentPixelDensity;
  const w = Math.floor(video.width * scaleFactor);
  const h = Math.floor(video.height * scaleFactor);
  
  const img = createImage(w, h);
  
  video.loadPixels();
  img.loadPixels();
  
  const srcPixels = video.pixels;
  const dstPixels = img.pixels;
  const videoW = video.width;
  const videoH = video.height;
  
  const error = Array(w * h * 4).fill(0);
  
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const pixelIndex = (y * w + x) * 4;
      
      const srcX = Math.floor((x / w) * videoW);
      const srcY = Math.floor((y / h) * videoH);
      const srcIdx = (srcY * videoW + srcX) * 4;
      
      let r = srcPixels[srcIdx] + error[pixelIndex];
      let g = srcPixels[srcIdx + 1] + error[pixelIndex + 1];
      let b = srcPixels[srcIdx + 2] + error[pixelIndex + 2];
      const a = srcPixels[srcIdx + 3];
      
      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));
      
      const closest = findClosestColor(r, g, b);
      const [cr, cg, cb] = closest.rgb;
      
      dstPixels[pixelIndex] = cr;
      dstPixels[pixelIndex + 1] = cg;
      dstPixels[pixelIndex + 2] = cb;
      dstPixels[pixelIndex + 3] = a;
      
      const errorR = r - cr;
      const errorG = g - cg;
      const errorB = b - cb;
      
      if (x + 1 < w) {
        const nextPixel = (y * w + x + 1) * 4;
        error[nextPixel] += errorR * 7 / 16;
        error[nextPixel + 1] += errorG * 7 / 16;
        error[nextPixel + 2] += errorB * 7 / 16;
      }
      
      if (y + 1 < h && x - 1 >= 0) {
        const nextPixel = ((y + 1) * w + x - 1) * 4;
        error[nextPixel] += errorR * 3 / 16;
        error[nextPixel + 1] += errorG * 3 / 16;
        error[nextPixel + 2] += errorB * 3 / 16;
      }
      
      if (y + 1 < h) {
        const nextPixel = ((y + 1) * w + x) * 4;
        error[nextPixel] += errorR * 5 / 16;
        error[nextPixel + 1] += errorG * 5 / 16;
        error[nextPixel + 2] += errorB * 5 / 16;
      }
      
      if (y + 1 < h && x + 1 < w) {
        const nextPixel = ((y + 1) * w + x + 1) * 4;
        error[nextPixel] += errorR * 1 / 16;
        error[nextPixel + 1] += errorG * 1 / 16;
        error[nextPixel + 2] += errorB * 1 / 16;
      }
    }
  }
  
  img.updatePixels();
  
  return img;
}

function keyPressed() {
  if (key.toLowerCase() === 's') {
    captureImage();
  }
}
