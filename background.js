const MENU_ID = "save-image-as-png";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Save Image as PNG",
    contexts: ["image"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;

  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: convertImageToPngDataUrl,
      args: [info.srcUrl]
    });

    if (!result || !result.dataUrl) {
      console.error("Save as PNG: conversion failed", result?.error);
      return;
    }

    const filename = buildFilename(info.srcUrl);

    await chrome.downloads.download({
      url: result.dataUrl,
      filename,
      saveAs: false
    });
  } catch (err) {
    console.error("Save as PNG failed:", err);
  }
});

function buildFilename(srcUrl) {
  try {
    const u = new URL(srcUrl);
    const base = u.pathname.split("/").pop() || "image";
    const nameWithoutExt = base.includes(".") ? base.substring(0, base.lastIndexOf(".")) : base;
    const safe = nameWithoutExt.replace(/[\\/:*?"<>|]/g, "_") || "image";
    return `${safe}.png`;
  } catch {
    return "image.png";
  }
}

// This function is injected into the page context.
async function convertImageToPngDataUrl(srcUrl) {
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function viaFetch() {
    const resp = await fetch(srcUrl, { credentials: "include" });
    const blob = await resp.blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!pngBlob) throw new Error("canvas.toBlob returned null");
    return blobToDataUrl(pngBlob);
  }

  async function viaImgElement() {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const loaded = new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });
    img.src = srcUrl;
    await loaded;
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!pngBlob) throw new Error("canvas.toBlob returned null (tainted canvas)");
    return blobToDataUrl(pngBlob);
  }

  try {
    const dataUrl = await viaFetch();
    return { dataUrl };
  } catch (e1) {
    try {
      const dataUrl = await viaImgElement();
      return { dataUrl };
    } catch (e2) {
      return { error: `${e1?.message || e1} / ${e2?.message || e2}` };
    }
  }
}
