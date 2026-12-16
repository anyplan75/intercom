/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 데스크톱 셸 preload — 노드 API 미노출. 웹과 동일하게 렌더러만 사용.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("intercomDesktop", {
  platform: process.platform,
  isDesktop: true,
  shareInvite: (text) => ipcRenderer.invoke("intercom-share-invite", text),
});
