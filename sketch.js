const PALETTE = [
  { hex: "#020b1a", rgb: [2, 11, 26] },
  { hex: "#401d11", rgb: [64, 29, 17] },
  { hex: "#b45d40", rgb: [180, 93, 64] },
  { hex: "#dd723c", rgb: [221, 114, 60] },
  { hex: "#ff9641", rgb: [255, 150, 65] },
  { hex: "#dcb697", rgb: [220, 182, 151] },
  { hex: "#9ba5ae", rgb: [155, 165, 174] },
  { hex: "#3e5879", rgb: [62, 88, 121] },
];

let video = null;
let ditheredImage;
let showDithered = true;
let pixelSize = 1;
let flashAlpha = 0;
let currentPixelDensity = 1;
let cameraFacingMode = "environment";
let detectedModel = "Unknown";
let physicalCameras = {
  ultraWide: null,
  wide: null,
  telephoto: null,
  front: null,
};
let lensOptions = [];
let activeLensId = "1";
let currentDeviceId = null;
let targetShaderZoom = 1.0;
let displayShaderZoom = 1.0;
let cameraSwitchToken = 0;
let isMobile = false;
let sampleCanvas = null;
let sampleCtx = null;

function setup() {
  isMobile =
    window.innerWidth <= 600 ||
    /iPhone|Android|iPod/i.test(navigator.userAgent || "");

  if (window.innerWidth <= 600) {
    const canvasWidth = window.innerWidth;
    const canvasHeight = (canvasWidth / 600) * 800;
    createCanvas(canvasWidth, canvasHeight);
  } else {
    createCanvas(600, 800);
  }

  noSmooth();

  sampleCanvas = document.createElement("canvas");
  sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

  setupViewportCentering();

  const hasModelOverride = new URLSearchParams(window.location.search).has(
    "model",
  );
  if (isMobile || hasModelOverride) {
    initializeCamerasWithEnumeration();
  } else {
    startDesktopCamera();
  }

  const shutterButton = document.getElementById("shutter-button");
  shutterButton.addEventListener("click", captureImage);

  const flipButton = document.getElementById("flip-button");
  flipButton.addEventListener("click", flipCamera);
}

function syncViewportCenter() {
  const mainEl = document.querySelector("main");
  if (!mainEl) return;
  const vv = window.visualViewport;
  const vw = vv ? vv.width : window.innerWidth;
  const vh = vv ? vv.height : window.innerHeight;
  const offsetTop = vv ? vv.offsetTop : 0;
  const offsetLeft = vv ? vv.offsetLeft : 0;

  mainEl.style.position = "fixed";
  mainEl.style.top = `${offsetTop}px`;
  mainEl.style.left = `${offsetLeft}px`;
  mainEl.style.width = `${vw}px`;
  mainEl.style.height = `${vh}px`;
  mainEl.style.display = "flex";
  mainEl.style.justifyContent = "center";
  mainEl.style.alignItems = "center";
}

function setupViewportCentering() {
  const canvases = document.querySelectorAll("canvas");
  const canvas = canvases[canvases.length - 1];
  if (canvas) {
    canvas.style.display = "block";
    canvas.style.margin = "0";
  }
  syncViewportCenter();
  window.addEventListener("resize", syncViewportCenter);
  window.addEventListener("orientationchange", () => {
    setTimeout(syncViewportCenter, 100);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewportCenter);
    window.visualViewport.addEventListener("scroll", syncViewportCenter);
  }
}

function sourceReady() {
  return !!(
    video &&
    video.elt &&
    video.elt.readyState >= 2 &&
    video.elt.videoWidth > 0
  );
}

async function captureImage() {
  if (!sourceReady()) return;

  if (video && video.elt) {
    video.elt.pause();
  }

  renderFrame(0);

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  const filename = `${year}-${month}-${day}_img${hours}${minutes}${seconds}.png`;

  flashAlpha = 255;

  if (isMobile && navigator.canShare) {
    try {
      const canvas = document.querySelector("canvas");
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (blob) {
        const file = new File([blob], filename, { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "Sunset Dither Photo",
          });
          if (video && video.elt) {
            video.elt.play();
          }
          return;
        }
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        console.log("Share failed, falling back to download:", err);
      } else {
        if (video && video.elt) {
          video.elt.play();
        }
        return;
      }
    }
    if (video && video.elt) {
      video.elt.play();
    }
  }

  saveCanvas(filename.replace(".png", ""), "png");
  if (video && video.elt) {
    video.elt.play();
  }
}

function startDesktopCamera() {
  stopCurrentVideo();
  video = createCapture({
    audio: false,
    video: {
      width: { ideal: 1280 },
      height: { ideal: 960 },
    },
  });
  video.hide();
}

function stopCurrentVideo() {
  if (!video) return;
  try {
    if (video.elt && video.elt.srcObject) {
      video.elt.srcObject.getTracks().forEach((track) => track.stop());
      video.elt.srcObject = null;
    }
    video.remove();
  } catch (e) {
    console.warn("Cleanup warning:", e);
  }
  video = null;
}

function classifyCameras(videoDevices) {
  const getCaps = (d) =>
    typeof d.getCapabilities === "function" ? d.getCapabilities() : null;

  const isFront = (d) => {
    const label = (d.label || "").toLowerCase();
    const caps = getCaps(d);
    const facing = caps && Array.isArray(caps.facingMode) ? caps.facingMode : [];
    if (facing.includes("user")) return true;
    return /\b(front|facetime|truedepth|center stage|selfie|user)\b/.test(label);
  };

  const isVirtualMulti = (d) => {
    const label = (d.label || "").toLowerCase();
    return /\b(dual|triple|virtual|desk view|continuity)\b/.test(label);
  };

  const frontCandidates = videoDevices.filter(isFront);
  const front =
    frontCandidates.find((d) => !/desk view/i.test(d.label || "")) ||
    frontCandidates[0] ||
    null;

  let rearPool = videoDevices.filter((d) => !isFront(d) && !isVirtualMulti(d));
  if (rearPool.length === 0) {
    rearPool = videoDevices.filter((d) => !isFront(d));
  }

  const ultraWide =
    rearPool.find((d) =>
      /ultra[\s-]?wide|0\.5x|13\s?mm/i.test(d.label || ""),
    ) || null;

  const telephoto =
    rearPool.find((d) =>
      /telephoto|\btele\b|tetraprism|periscope|\b([3458])x\b|(77|100|120|200)\s?mm/i.test(
        d.label || "",
      ),
    ) || null;

  const wide =
    rearPool.find(
      (d) =>
        d !== ultraWide &&
        d !== telephoto &&
        /^(back camera|back wide camera|back fusion camera|rear camera)$/i.test(
          (d.label || "").trim(),
        ),
    ) ||
    rearPool.find(
      (d) =>
        d !== ultraWide &&
        d !== telephoto &&
        /\b(back|rear|wide|main|fusion|environment)\b/i.test(d.label || ""),
    ) ||
    rearPool.find((d) => d !== ultraWide && d !== telephoto) ||
    videoDevices.find((d) => !isFront(d)) ||
    null;

  return { ultraWide, wide, telephoto, front };
}

function detectPhoneProfile(cams) {
  const params = new URLSearchParams(window.location.search);
  const override = (params.get("model") || "").toLowerCase();

  const sw = Math.round(Math.min(window.screen.width, window.screen.height));
  const sh = Math.round(Math.max(window.screen.width, window.screen.height));
  const ua = navigator.userAgent || "";
  const isIPhone =
    /iPhone/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1 && sw <= 460);

  const { ultraWide, wide, telephoto } = cams;

  if (override.includes("18pro") || override.includes("17pro")) {
    const fallbackCam = wide || ultraWide || telephoto;
    return {
      model: "iPhone 18 Pro",
      lenses: [
        { id: "0.5", label: "0.5", camera: ultraWide || fallbackCam, zoom: 1.0 },
        { id: "1", label: "1", camera: wide || fallbackCam, zoom: 1.0 },
        { id: "2", label: "2", camera: wide || fallbackCam, zoom: 2.0 },
        { id: "4", label: "4", camera: telephoto || fallbackCam, zoom: 1.0 },
        { id: "8", label: "8", camera: telephoto || fallbackCam, zoom: 2.0 },
      ],
    };
  }
  if (override.includes("16pro") || override.includes("15promax")) {
    const fallbackCam = wide || ultraWide || telephoto;
    return {
      model: "iPhone 16 Pro",
      lenses: [
        { id: "0.5", label: "0.5", camera: ultraWide || fallbackCam, zoom: 1.0 },
        { id: "1", label: "1", camera: wide || fallbackCam, zoom: 1.0 },
        { id: "2", label: "2", camera: wide || fallbackCam, zoom: 2.0 },
        { id: "5", label: "5", camera: telephoto || fallbackCam, zoom: 1.0 },
      ],
    };
  }
  if (override.includes("15pro") || override.includes("14pro")) {
    const fallbackCam = wide || ultraWide || telephoto;
    return {
      model: "iPhone 15 Pro",
      lenses: [
        { id: "0.5", label: "0.5", camera: ultraWide || fallbackCam, zoom: 1.0 },
        { id: "1", label: "1", camera: wide || fallbackCam, zoom: 1.0 },
        { id: "2", label: "2", camera: wide || fallbackCam, zoom: 2.0 },
        { id: "3", label: "3", camera: telephoto || fallbackCam, zoom: 1.0 },
      ],
    };
  }

  if (telephoto) {
    const teleLabel = (telephoto.label || "").toLowerCase();

    if (/\b5x\b|120\s?mm/.test(teleLabel)) {
      return {
        model: "iPhone 16 Pro / 15 Pro Max",
        lenses: [
          { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
          { id: "1", label: "1", camera: wide, zoom: 1.0 },
          { id: "2", label: "2", camera: wide, zoom: 2.0 },
          { id: "5", label: "5", camera: telephoto, zoom: 1.0 },
        ],
      };
    }

    if (/\b3x\b|77\s?mm/.test(teleLabel)) {
      return {
        model: "iPhone 15 Pro / 14 Pro",
        lenses: [
          { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
          { id: "1", label: "1", camera: wide, zoom: 1.0 },
          { id: "2", label: "2", camera: wide, zoom: 2.0 },
          { id: "3", label: "3", camera: telephoto, zoom: 1.0 },
        ],
      };
    }

    if (
      (sw === 402 && sh === 874) ||
      (sw === 440 && sh === 956) ||
      /\b4x\b|100\s?mm/.test(teleLabel)
    ) {
      const isMax = sw === 440 && sh === 956;
      return {
        model: isMax ? "iPhone 18 Pro Max" : "iPhone 18 Pro",
        lenses: [
          { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
          { id: "1", label: "1", camera: wide, zoom: 1.0 },
          { id: "2", label: "2", camera: wide, zoom: 2.0 },
          { id: "4", label: "4", camera: telephoto, zoom: 1.0 },
          { id: "8", label: "8", camera: telephoto, zoom: 2.0 },
        ],
      };
    }

    if (sw === 430 && sh === 932) {
      return {
        model: "iPhone 15 Pro Max",
        lenses: [
          { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
          { id: "1", label: "1", camera: wide, zoom: 1.0 },
          { id: "2", label: "2", camera: wide, zoom: 2.0 },
          { id: "5", label: "5", camera: telephoto, zoom: 1.0 },
        ],
      };
    }

    if (sw === 393 && sh === 852) {
      return {
        model: "iPhone 15 Pro",
        lenses: [
          { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
          { id: "1", label: "1", camera: wide, zoom: 1.0 },
          { id: "2", label: "2", camera: wide, zoom: 2.0 },
          { id: "3", label: "3", camera: telephoto, zoom: 1.0 },
        ],
      };
    }

    if ((sw === 390 && sh === 844) || (sw === 428 && sh === 926)) {
      return {
        model: "iPhone 13 Pro",
        lenses: [
          { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
          { id: "1", label: "1", camera: wide, zoom: 1.0 },
          { id: "3", label: "3", camera: telephoto, zoom: 1.0 },
        ],
      };
    }

    return {
      model: isIPhone ? "iPhone 18 Pro" : "Pro Multi-Camera",
      lenses: isIPhone
        ? [
            { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
            { id: "1", label: "1", camera: wide, zoom: 1.0 },
            { id: "2", label: "2", camera: wide, zoom: 2.0 },
            { id: "4", label: "4", camera: telephoto, zoom: 1.0 },
            { id: "8", label: "8", camera: telephoto, zoom: 2.0 },
          ]
        : [
            { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
            { id: "1", label: "1", camera: wide, zoom: 1.0 },
            { id: "2", label: "2", camera: wide, zoom: 2.0 },
            { id: "4", label: "4", camera: telephoto, zoom: 1.0 },
          ],
    };
  }

  if (ultraWide && wide) {
    return {
      model: isIPhone ? "iPhone (Dual Fusion)" : "Dual Camera",
      lenses: [
        { id: "0.5", label: "0.5", camera: ultraWide, zoom: 1.0 },
        { id: "1", label: "1", camera: wide, zoom: 1.0 },
        { id: "2", label: "2", camera: wide, zoom: 2.0 },
      ],
    };
  }

  if (wide) {
    return {
      model: "Single Camera",
      lenses: [
        { id: "1", label: "1", camera: wide, zoom: 1.0 },
        { id: "2", label: "2", camera: wide, zoom: 2.0 },
      ],
    };
  }

  return { model: "Generic", lenses: [] };
}

async function initializeCamerasWithEnumeration() {
  try {
    const probeStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "environment" },
    });
    probeStream.getTracks().forEach((track) => track.stop());

    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter((d) => d.kind === "videoinput");

    physicalCameras = classifyCameras(videoDevices);
    const profile = detectPhoneProfile(physicalCameras);
    detectedModel = profile.model;
    lensOptions = profile.lenses;

    console.log(`[Sunset Dither Cam] Detected ${detectedModel}`, {
      lenses: lensOptions.map((l) => l.label),
      cameras: videoDevices.map((d) => d.label),
    });

    buildLensSelector();

    const defaultLens =
      lensOptions.find((l) => l.id === "1" && l.camera) ||
      lensOptions.find((l) => l.camera);

    if (defaultLens) {
      await selectLens(defaultLens.id);
    } else {
      await openCameraStream(null, cameraFacingMode);
    }
  } catch (err) {
    console.error("Error enumerating cameras:", err);
    await openCameraStream(null, cameraFacingMode);
  }
}

async function applyTrackOrShaderZoom(desiredZoom) {
  if (video && video.elt && video.elt.srcObject) {
    const track = video.elt.srcObject.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === "function") {
      try {
        const caps = track.getCapabilities();
        if (
          caps &&
          caps.zoom &&
          typeof caps.zoom.max === "number" &&
          caps.zoom.max >= desiredZoom
        ) {
          const clampedZoom = Math.max(
            caps.zoom.min || 1,
            Math.min(desiredZoom, caps.zoom.max),
          );
          await track.applyConstraints({ advanced: [{ zoom: clampedZoom }] });
          targetShaderZoom = 1.0;
          displayShaderZoom = 1.0;
          return;
        }
      } catch (e) {
        // Fallback to center sensor crop on iOS WebKit
      }
    }
  }
  targetShaderZoom = desiredZoom;
}

async function openCameraStream(deviceId, fallbackFacing) {
  const token = ++cameraSwitchToken;
  stopCurrentVideo();

  const baseRes = {
    width: { ideal: 1280 },
    height: { ideal: 960 },
  };

  let stream = null;
  if (deviceId) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          deviceId: { exact: deviceId },
          ...baseRes,
        },
      });
    } catch (err) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { deviceId: { exact: deviceId } },
        });
      } catch (err2) {
        console.warn("Exact deviceId failed, falling back to facingMode:", err2);
      }
    }
  }

  if (!stream) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: fallbackFacing || "environment",
          ...baseRes,
        },
      });
    } catch (err) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: true,
      });
    }
  }

  if (token !== cameraSwitchToken) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }

  currentDeviceId = deviceId;

  const domVid = document.createElement("video");
  domVid.setAttribute("playsinline", "");
  domVid.setAttribute("webkit-playsinline", "");
  domVid.muted = true;
  domVid.autoplay = true;
  domVid.style.display = "none";
  document.body.appendChild(domVid);

  const vid = new p5.MediaElement(domVid, window);
  vid.loadedmetadata = false;

  domVid.addEventListener("loadedmetadata", () => {
    vid.width = domVid.width = domVid.videoWidth;
    vid.height = domVid.height = domVid.videoHeight;
    vid.loadedmetadata = true;
    domVid.play().catch(() => {});
  });

  domVid.srcObject = stream;
  domVid.play().catch(() => {});
  video = vid;
}

async function selectLens(lensId) {
  const lens = lensOptions.find((l) => l.id === lensId);
  if (!lens || !lens.camera) return;

  activeLensId = lens.id;
  buildLensSelector();

  const samePhysicalSensor =
    video &&
    video.elt &&
    video.elt.srcObject &&
    currentDeviceId === lens.camera.deviceId;

  if (samePhysicalSensor) {
    await applyTrackOrShaderZoom(lens.zoom);
  } else {
    targetShaderZoom = lens.zoom;
    displayShaderZoom = lens.zoom;
    await openCameraStream(lens.camera.deviceId, "environment");
    if (lens.zoom > 1.0) {
      await applyTrackOrShaderZoom(lens.zoom);
    }
  }
}

function buildLensSelector() {
  const container = document.getElementById("lens-selector");
  if (!container) return;
  container.innerHTML = "";

  if (cameraFacingMode !== "environment") {
    container.style.display = "none";
    return;
  }

  const availableLenses = lensOptions.filter((l) => l.camera);
  if (availableLenses.length <= 1) {
    container.style.display = "none";
    return;
  }

  container.style.display = "flex";

  lensOptions.forEach((lens) => {
    const btn = document.createElement("button");
    btn.className = "lens-btn";

    if (lens.id === activeLensId && lens.camera) {
      btn.classList.add("active");
    }

    if (!lens.camera) {
      btn.classList.add("disabled");
    }

    btn.textContent =
      lens.id === activeLensId && lens.camera ? `${lens.label}×` : lens.label;

    if (lens.camera) {
      btn.addEventListener("click", () => {
        selectLens(lens.id);
      });
    }

    container.appendChild(btn);
  });
}

async function flipCamera() {
  if (cameraFacingMode === "user") {
    cameraFacingMode = "environment";
    buildLensSelector();

    const restoreLens =
      lensOptions.find((l) => l.id === activeLensId && l.camera) ||
      lensOptions.find((l) => l.id === "1" && l.camera) ||
      lensOptions.find((l) => l.camera);

    if (restoreLens) {
      currentDeviceId = null;
      await selectLens(restoreLens.id);
    } else {
      targetShaderZoom = 1.0;
      displayShaderZoom = 1.0;
      await openCameraStream(null, "environment");
    }
  } else {
    cameraFacingMode = "user";
    currentDeviceId = null;
    targetShaderZoom = 1.0;
    displayShaderZoom = 1.0;
    buildLensSelector();

    const frontId = physicalCameras.front
      ? physicalCameras.front.deviceId
      : null;
    await openCameraStream(frontId, "user");
  }
}

function renderFrame(currentFlashAlpha) {
  background(0);

  displayShaderZoom += (targetShaderZoom - displayShaderZoom) * 0.38;
  if (Math.abs(targetShaderZoom - displayShaderZoom) < 0.004) {
    displayShaderZoom = targetShaderZoom;
  }

  if (!sourceReady()) return;

  const vw = video.elt.videoWidth || video.width;
  const vh = video.elt.videoHeight || video.height;
  const activeZoom = Math.max(displayShaderZoom, 1.0);

  const canvasAspect = width / height;
  const videoAspect = vw / vh;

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

  if (cameraFacingMode === "user") {
    push();
    translate(width, 0);
    scale(-1, 1);
    if (showDithered) {
      ditheredImage = applyFloydSteinbergDither(activeZoom);
      image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
    } else {
      image(video, drawX, drawY, drawWidth, drawHeight);
    }
    pop();
  } else {
    if (showDithered) {
      ditheredImage = applyFloydSteinbergDither(activeZoom);
      image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
    } else {
      image(video, drawX, drawY, drawWidth, drawHeight);
    }
  }

  if (currentFlashAlpha > 0) {
    fill(220, 182, 151, currentFlashAlpha);
    rect(0, 0, width, height);
  }
}

function draw() {
  renderFrame(flashAlpha);
  if (flashAlpha > 0.5) {
    flashAlpha *= 0.5;
  } else {
    flashAlpha = 0;
  }
}

function findClosestColor(r, g, b) {
  let closestColor = PALETTE[0];
  let closestDistance = Infinity;

  for (let color of PALETTE) {
    const [cr, cg, cb] = color.rgb;
    const distance =
      (r - cr) * (r - cr) + (g - cg) * (g - cg) + (b - cb) * (b - cb);

    if (distance < closestDistance) {
      closestDistance = distance;
      closestColor = color;
    }
  }

  return closestColor;
}

function applyFloydSteinbergDither(activeZoom) {
  const videoW = video.elt.videoWidth || video.width;
  const videoH = video.elt.videoHeight || video.height;

  const baseScale = Math.min(1, 640 / Math.max(videoW, videoH, 1));
  const w = Math.max(2, Math.floor(videoW * baseScale * currentPixelDensity));
  const h = Math.max(2, Math.floor(videoH * baseScale * currentPixelDensity));

  if (sampleCanvas.width !== w || sampleCanvas.height !== h) {
    sampleCanvas.width = w;
    sampleCanvas.height = h;
  }

  const zoom = Math.max(activeZoom || 1.0, 1.0);
  const cropW = videoW / zoom;
  const cropH = videoH / zoom;
  const sx = (videoW - cropW) * 0.5;
  const sy = (videoH - cropH) * 0.5;

  sampleCtx.drawImage(video.elt, sx, sy, cropW, cropH, 0, 0, w, h);
  const srcPixels = sampleCtx.getImageData(0, 0, w, h).data;

  const img = createImage(w, h);
  img.loadPixels();
  const dstPixels = img.pixels;
  const error = new Float32Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const pixelIndex = (y * w + x) * 4;

      let r = srcPixels[pixelIndex] + error[pixelIndex];
      let g = srcPixels[pixelIndex + 1] + error[pixelIndex + 1];
      let b = srcPixels[pixelIndex + 2] + error[pixelIndex + 2];
      const a = srcPixels[pixelIndex + 3];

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
        error[nextPixel] += (errorR * 7) / 16;
        error[nextPixel + 1] += (errorG * 7) / 16;
        error[nextPixel + 2] += (errorB * 7) / 16;
      }

      if (y + 1 < h && x - 1 >= 0) {
        const nextPixel = ((y + 1) * w + x - 1) * 4;
        error[nextPixel] += (errorR * 3) / 16;
        error[nextPixel + 1] += (errorG * 3) / 16;
        error[nextPixel + 2] += (errorB * 3) / 16;
      }

      if (y + 1 < h) {
        const nextPixel = ((y + 1) * w + x) * 4;
        error[nextPixel] += (errorR * 5) / 16;
        error[nextPixel + 1] += (errorG * 5) / 16;
        error[nextPixel + 2] += (errorB * 5) / 16;
      }

      if (y + 1 < h && x + 1 < w) {
        const nextPixel = ((y + 1) * w + x + 1) * 4;
        error[nextPixel] += (errorR * 1) / 16;
        error[nextPixel + 1] += (errorG * 1) / 16;
        error[nextPixel + 2] += (errorB * 1) / 16;
      }
    }
  }

  img.updatePixels();
  return img;
}

function keyPressed() {
  if (key.toLowerCase() === "s") {
    captureImage();
  }
}
