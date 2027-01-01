import * as THREE from 'three';

const _ndc = new THREE.Vector2();
const _worldPos = new THREE.Vector3();
const _proj = new THREE.Vector3();

const CTRL_LABELS = {
  sidestick: 'SIDESTICK',
  throttle: 'THRUST LEVERS',
  flaps: 'FLAPS LEVER',
  spoiler: 'SPEEDBRAKE',
  gear: 'LANDING GEAR',
  tiller: 'NOSEWHEEL TILLER',
  fcp_ap: 'FCP · AP MASTER',
  fcp_athr: 'FCP · A/THR',
  fcp_hdg: 'FCP · HDG / NAV',
  fcp_alt: 'FCP · ALT / VS',
  fcp_apr: 'FCP · ILS APR',
  door: 'COCKPIT DOOR'
};

const CLICK_ONLY_CTRLS = new Set(['gear', 'fcp_ap', 'fcp_athr', 'fcp_hdg', 'fcp_alt', 'fcp_apr', 'door']);

/**
 * Direct 3D Interactive Airbus A220 Cockpit Controls Raycaster & Drag Controller
 * - Zero extra draw calls (shared invisible hitboxes `visible: false` attached to live GLB `anim_*` pivots!)
 * - Supports mouse & touch drag for Sidestick, Dual PW1500G Thrust Levers (+ reverse), Flaps (0-5),
 *   Speedbrake (0-100%), Steering Tiller, plus click toggles for Gear Handle, FCP buttons, and Armored Door!
 * - Drives Hasbulla's sculpted pilot hands directly to the active control in real time!
 */
export class CockpitInteractor {
  constructor({ camera, domElement, cameraRig, fdm, autopilot, inputManager, spatialAudio, tooltipEl, callbacks = {} }) {
    this.camera = camera;
    this.domElement = domElement;
    this.cameraRig = cameraRig;
    this.fdm = fdm;
    this.autopilot = autopilot;
    this.inputManager = inputManager;
    this.spatialAudio = spatialAudio;
    this.tooltipEl = tooltipEl;
    this.callbacks = callbacks;

    this.cockpit = null;
    this.raycaster = new THREE.Raycaster();
    this.hitMat = new THREE.MeshBasicMaterial({ visible: false, depthWrite: false });
    this.hitMeshes = [];
    this.hitById = new Map();
    this._attachedKey = '';

    this.hoveredCtrl = null;
    this.activeCtrl = null;
    this.activePointerId = null;
    this._startX = 0;
    this._startY = 0;
    this._startThrottle = 0;
    this._startFlapsIdx = 0;
    this._startSpoiler = 0;
    this._totalDragPx = 0;
    this._lastTipX = 0;
    this._lastTipY = 0;

    this._bindEvents();
  }

  bindCockpit(cockpit) {
    if (this.cockpit === cockpit) {
      this._ensureHitboxesAttached();
      return;
    }
    this._clearHitboxes();
    this.cockpit = cockpit;
    this._ensureHitboxesAttached();
  }

  _clearHitboxes() {
    for (const m of this.hitMeshes) {
      if (m.parent) m.parent.remove(m);
      m.geometry?.dispose();
    }
    this.hitMeshes = [];
    this.hitById.clear();
    this._attachedKey = '';
  }

  _addHitbox(ctrlId, parent, geo, lx, ly, lz) {
    if (!parent) return;
    const mesh = new THREE.Mesh(geo, this.hitMat);
    mesh.position.set(lx, ly, lz);
    mesh.userData.ctrlId = ctrlId;
    mesh.name = `hit_${ctrlId}`;
    parent.add(mesh);
    this.hitMeshes.push(mesh);
    this.hitById.set(ctrlId, mesh);
  }

  _ensureHitboxesAttached() {
    const cp = this.cockpit;
    if (!cp || !cp.realDeckRoot) return;
    const loaded = cp.isLoaded ? cp.isLoaded() : false;
    const key = loaded ? 'glb' : 'fallback';
    if (this._attachedKey === key && this.hitMeshes.length > 0) return;

    this._clearHitboxes();
    this._attachedKey = key;
    const an = cp.animNodes || {};

    if (loaded && an.sidestickL) {
      this._addHitbox('sidestick', an.sidestickL, new THREE.CylinderGeometry(0.088, 0.088, 0.24, 10), -0.020, 0.118, 0.068);
    } else {
      this._addHitbox('sidestick', cp.realDeckRoot, new THREE.CylinderGeometry(0.088, 0.088, 0.24, 10), -0.983, 0.106, -0.368);
    }

    if (loaded && an.throttleL) {
      this._addHitbox('throttle', an.throttleL, new THREE.BoxGeometry(0.16, 0.16, 0.14), 0.0275, 0.345, 0.054);
    } else {
      this._addHitbox('throttle', cp.realDeckRoot, new THREE.BoxGeometry(0.16, 0.16, 0.14), 0.0, 0.086, -0.086);
    }

    if (loaded && an.flaps) {
      this._addHitbox('flaps', an.flaps, new THREE.BoxGeometry(0.10, 0.12, 0.11), 0.0, 0.185, -0.034);
    } else {
      this._addHitbox('flaps', cp.realDeckRoot, new THREE.BoxGeometry(0.10, 0.12, 0.11), 0.049, -0.008, 0.161);
    }

    if (loaded && an.spoiler) {
      this._addHitbox('spoiler', an.spoiler, new THREE.BoxGeometry(0.09, 0.13, 0.10), 0.0, 0.086, 0.0);
    } else {
      this._addHitbox('spoiler', cp.realDeckRoot, new THREE.BoxGeometry(0.09, 0.13, 0.10), -0.064, 0.046, 0.184);
    }

    if (loaded && an.gearhandle) {
      this._addHitbox('gear', an.gearhandle, new THREE.BoxGeometry(0.085, 0.12, 0.10), 0.0, 0.045, 0.044);
    } else {
      this._addHitbox('gear', cp.realDeckRoot, new THREE.BoxGeometry(0.085, 0.12, 0.10), -0.018, 0.155, -0.600);
    }

    if (loaded && an.tillerL) {
      this._addHitbox('tiller', an.tillerL, new THREE.CylinderGeometry(0.085, 0.085, 0.09, 10), 0.0, 0.018, 0.0);
    } else {
      this._addHitbox('tiller', cp.realDeckRoot, new THREE.CylinderGeometry(0.085, 0.085, 0.09, 10), -1.078, 0.038, -0.303);
    }

    // FCP autopilot pushbuttons directly beneath real amber 7-segment display
    this._addHitbox('fcp_ap', cp.realDeckRoot, new THREE.BoxGeometry(0.038, 0.022, 0.032), -0.001, 0.393, -0.525);
    this._addHitbox('fcp_athr', cp.realDeckRoot, new THREE.BoxGeometry(0.038, 0.022, 0.032), -0.001, 0.373, -0.525);
    this._addHitbox('fcp_hdg', cp.realDeckRoot, new THREE.BoxGeometry(0.038, 0.022, 0.032), -0.075, 0.371, -0.525);
    this._addHitbox('fcp_alt', cp.realDeckRoot, new THREE.BoxGeometry(0.038, 0.022, 0.032), 0.044, 0.353, -0.525);
    this._addHitbox('fcp_apr', cp.realDeckRoot, new THREE.BoxGeometry(0.038, 0.022, 0.032), -0.075, 0.334, -0.525);

    if (cp.doorPivot) {
      this._addHitbox('door', cp.doorPivot, new THREE.BoxGeometry(0.18, 0.24, 0.14), 0.59, 0.88, -0.06);
    }
  }

  _isUsable() {
    if (!this.cameraRig?.isInterior || !this.cockpit?.realDeckRoot?.visible) return false;
    if (this.callbacks.isActive && !this.callbacks.isActive()) return false;
    return true;
  }

  hitTest(clientX, clientY) {
    if (!this._isUsable()) return null;
    this._ensureHitboxesAttached();
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.cockpit.realDeckRoot.updateMatrixWorld(true);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length > 0) {
      return hits[0].object.userData.ctrlId || null;
    }
    return null;
  }

  projectControlToScreen(ctrlId) {
    this._ensureHitboxesAttached();
    const mesh = this.hitById.get(ctrlId);
    if (!mesh || !this.cockpit?.realDeckRoot) return null;
    this.cockpit.realDeckRoot.updateMatrixWorld(true);
    mesh.getWorldPosition(_worldPos);
    _proj.copy(_worldPos).project(this.camera);
    const rect = this.domElement.getBoundingClientRect();
    return {
      x: rect.left + (_proj.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-_proj.y * 0.5 + 0.5) * rect.height,
      inFront: _proj.z >= -1 && _proj.z <= 1
    };
  }

  _formatTooltipValue(ctrlId) {
    const fdm = this.fdm;
    switch (ctrlId) {
      case 'sidestick':
        return `P ${Math.round((this.inputManager.cockpitPitch || fdm.ctrlPitch) * 100)}% · R ${Math.round((this.inputManager.cockpitRoll || fdm.ctrlRoll) * 100)}%`;
      case 'throttle': {
        if (this.inputManager.cockpitReverse) return 'MAX REV';
        const pct = Math.round(fdm.throttle * 100);
        const detent = pct >= 95 ? 'TOGA' : pct >= 76 ? 'CLB' : pct <= 3 ? 'IDLE' : 'MAN';
        return `${pct}% · ${detent}`;
      }
      case 'flaps':
        return `POS ${fdm.flapsIndex}`;
      case 'spoiler':
        return `${Math.round((this.inputManager.cockpitSpoiler || fdm.spoilersDeploy || 0) * 100)}%`;
      case 'gear':
        return fdm.onGround && fdm.aglM < 1.5 ? 'LOCKED (WOW)' : fdm.gearDown ? 'DOWN' : 'UP';
      case 'tiller':
        return `${Math.round((this.inputManager.cockpitYaw || 0) * 70)}°`;
      case 'fcp_ap':
        return this.autopilot.enabled ? 'ON' : 'OFF';
      case 'fcp_athr':
        return this.autopilot.autoThrottle ? 'ON' : 'MAN';
      case 'fcp_hdg':
        return this.autopilot.latMode;
      case 'fcp_alt':
        return this.autopilot.vertMode;
      case 'fcp_apr':
        return this.autopilot.ilsArmed ? 'ARM' : 'OFF';
      case 'door':
        return this.cockpit?.isDoorOpen?.() ? 'OPEN' : 'LOCKED';
      default:
        return '';
    }
  }

  clearTooltip() {
    this.hoveredCtrl = null;
    if (this.tooltipEl) this.tooltipEl.classList.add('hidden');
  }

  _updateTooltip(ctrlId, cx, cy) {
    const el = this.tooltipEl;
    if (!el) return;
    if (!ctrlId) {
      el.classList.add('hidden');
      return;
    }
    const lbl = CTRL_LABELS[ctrlId] || ctrlId.toUpperCase();
    const val = this._formatTooltipValue(ctrlId);
    const key = `${lbl}|${val}`;
    if (el._prevKey !== key) {
      el.innerHTML = `<span class="cct-name">${lbl}</span><strong class="cct-val">${val}</strong>`;
      el._prevKey = key;
    }
    const tx = Math.min(window.innerWidth - 190, Math.max(12, cx + 16));
    const ty = Math.max(54, cy - 36);
    el.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    el.classList.remove('hidden');
  }

  tryBeginGrab(clientX, clientY, pointerId = 'mouse') {
    const hit = this.hitTest(clientX, clientY);
    if (!hit) return false;
    this.activeCtrl = hit;
    this.activePointerId = pointerId;
    this._startX = clientX;
    this._startY = clientY;
    this._lastTipX = clientX;
    this._lastTipY = clientY;
    this._totalDragPx = 0;
    this._startThrottle = this.fdm.throttle;
    this._startFlapsIdx = this.fdm.flapsIndex;
    this._startSpoiler = this.inputManager.cockpitSpoiler || this.fdm.spoilersDeploy || 0;

    this.cockpit?.pilotHands?.setActiveControl(hit);
    this.domElement.style.cursor = CLICK_ONLY_CTRLS.has(hit) ? 'pointer' : 'grabbing';
    this._updateTooltip(hit, clientX, clientY);
    return true;
  }

  _handleMove(clientX, clientY, pointerId = 'mouse') {
    if (this.activeCtrl && pointerId === this.activePointerId) {
      const dx = clientX - this._startX;
      const dy = clientY - this._startY;
      this._totalDragPx = Math.max(this._totalDragPx, Math.hypot(dx, dy));
      this._lastTipX = clientX;
      this._lastTipY = clientY;

      if (this.activeCtrl === 'sidestick') {
        // Pull down (dy > 0) = Pitch UP (+1); push right (dx > 0) = Bank RIGHT (+1)
        const pitch = THREE.MathUtils.clamp(dy / 110, -1, 1);
        const roll = THREE.MathUtils.clamp(dx / 110, -1, 1);
        this.inputManager.setCockpitStick(pitch, roll);
      } else if (this.activeCtrl === 'throttle') {
        const raw = this._startThrottle + (-dy / 160);
        if (this.fdm.onGround && raw < -0.10) {
          this.fdm.throttle = 0;
          this.inputManager.touchThrottle = null;
          this.inputManager.setCockpitReverse(true);
        } else {
          this.inputManager.setCockpitReverse(false);
          const thr = THREE.MathUtils.clamp(raw, 0, 1);
          this.fdm.throttle = thr;
          this.inputManager.touchThrottle = null;
        }
      } else if (this.activeCtrl === 'flaps') {
        const step = Math.round(dy / 26);
        const nextIdx = THREE.MathUtils.clamp(this._startFlapsIdx + step, 0, 5);
        if (nextIdx !== this.fdm.flapsIndex) {
          this.fdm.setFlaps(nextIdx);
          this.spatialAudio?.playChime(580 + nextIdx * 32, 0.06);
          this.callbacks.onFlapsChange?.(nextIdx);
        }
      } else if (this.activeCtrl === 'spoiler') {
        const val = THREE.MathUtils.clamp(this._startSpoiler + dy / 110, 0, 1);
        this.inputManager.setCockpitSpoiler(val);
      } else if (this.activeCtrl === 'tiller') {
        const yaw = THREE.MathUtils.clamp(dx / 90, -1, 1);
        this.inputManager.setCockpitYaw(yaw);
      }

      this._updateTooltip(this.activeCtrl, clientX, clientY);
      return;
    }

    if (pointerId !== 'mouse') return;
    const hit = this.hitTest(clientX, clientY);
    this.hoveredCtrl = hit;
    if (hit) {
      this.domElement.style.cursor = CLICK_ONLY_CTRLS.has(hit) ? 'pointer' : 'grab';
      this._updateTooltip(hit, clientX, clientY);
    } else if (!this.cameraRig?.isDragging) {
      this.domElement.style.cursor = 'grab';
      this._updateTooltip(null, 0, 0);
    } else {
      this._updateTooltip(null, 0, 0);
    }
  }

  _executeClickAction(ctrlId) {
    if (ctrlId === 'gear') {
      this.cockpit?.pilotHands?.triggerRightReach('gear', 1.45);
      this.callbacks.onToggleGear?.();
    } else if (ctrlId === 'flaps') {
      this.cockpit?.pilotHands?.triggerRightReach('flaps', 1.45);
      this.callbacks.onCycleFlaps?.();
    } else if (ctrlId === 'spoiler') {
      const next = (this.inputManager.cockpitSpoiler || 0) > 0.25 ? 0 : 1;
      this.inputManager.setCockpitSpoiler(next);
      this.cockpit?.pilotHands?.triggerRightReach('spoiler', 1.35);
      this.callbacks.onToast?.(`SPEEDBRAKES ${next > 0 ? 'DEPLOYED' : 'RETRACTED'}`);
    } else if (ctrlId === 'fcp_ap') {
      this.cockpit?.pilotHands?.triggerRightReach('fcp_ap', 1.25);
      this.callbacks.onToggleAP?.();
    } else if (ctrlId === 'fcp_athr') {
      this.cockpit?.pilotHands?.triggerRightReach('fcp_athr', 1.2);
      this.callbacks.onFcpMode?.('ATHR');
    } else if (ctrlId === 'fcp_hdg') {
      this.cockpit?.pilotHands?.triggerRightReach('fcp_hdg', 1.2);
      this.callbacks.onFcpMode?.('HDG');
    } else if (ctrlId === 'fcp_alt') {
      this.cockpit?.pilotHands?.triggerRightReach('fcp_alt', 1.2);
      this.callbacks.onFcpMode?.('ALT');
    } else if (ctrlId === 'fcp_apr') {
      this.cockpit?.pilotHands?.triggerRightReach('fcp_apr', 1.2);
      this.callbacks.onFcpMode?.('APR');
    } else if (ctrlId === 'door') {
      this.callbacks.onToggleDoor?.();
    }
  }

  _handleUp(pointerId = 'mouse') {
    if (!this.activeCtrl || pointerId !== this.activePointerId) return;
    const released = this.activeCtrl;
    const wasClick = this._totalDragPx < 8;

    if (released === 'sidestick') {
      this.inputManager.setCockpitStick(0, 0, false);
    } else if (released === 'tiller') {
      this.inputManager.setCockpitYaw(0);
    }

    if (wasClick && (CLICK_ONLY_CTRLS.has(released) || released === 'flaps' || released === 'spoiler')) {
      this._executeClickAction(released);
    }

    this.activeCtrl = null;
    this.activePointerId = null;
    this.cockpit?.pilotHands?.setActiveControl(null);
    if (this.hoveredCtrl) {
      this.domElement.style.cursor = CLICK_ONLY_CTRLS.has(this.hoveredCtrl) ? 'pointer' : 'grab';
      this._updateTooltip(this.hoveredCtrl, this._lastTipX, this._lastTipY);
    } else {
      this.domElement.style.cursor = 'grab';
      this._updateTooltip(null, 0, 0);
    }
  }

  handleWheel(clientX, clientY, deltaY) {
    const hit = this.hitTest(clientX, clientY);
    if (!hit) return false;
    const dir = deltaY < 0 ? 1 : -1;
    if (hit === 'throttle') {
      this.fdm.throttle = THREE.MathUtils.clamp(this.fdm.throttle + dir * 0.05, 0, 1);
      this.inputManager.setCockpitReverse(false);
      this.cockpit?.pilotHands?.triggerRightReach('throttle', 0.9);
      this._updateTooltip('throttle', clientX, clientY);
      return true;
    }
    if (hit === 'flaps') {
      const next = THREE.MathUtils.clamp(this.fdm.flapsIndex + dir, 0, 5);
      this.fdm.setFlaps(next);
      this.cockpit?.pilotHands?.triggerRightReach('flaps', 1.25);
      this.callbacks.onFlapsChange?.(next);
      this._updateTooltip('flaps', clientX, clientY);
      return true;
    }
    if (hit === 'fcp_hdg') {
      this.cockpit?.pilotHands?.triggerRightReach('fcp_hdg', 1.0);
      this.callbacks.onAdjustHeading?.(dir * 5);
      return true;
    }
    return false;
  }

  _bindEvents() {
    if (!this.domElement || typeof window === 'undefined') return;
    window.addEventListener('mousemove', (e) => this._handleMove(e.clientX, e.clientY, 'mouse'));
    window.addEventListener('mouseup', () => this._handleUp('mouse'));

    window.addEventListener('touchmove', (e) => {
      if (this.activeCtrl === null || this.activePointerId === 'mouse') return;
      for (const t of e.changedTouches) {
        if (t.identifier === this.activePointerId) {
          this._handleMove(t.clientX, t.clientY, t.identifier);
          break;
        }
      }
    }, { passive: true });

    const endTouch = (e) => {
      if (this.activeCtrl === null || this.activePointerId === 'mouse') return;
      for (const t of e.changedTouches) {
        if (t.identifier === this.activePointerId) {
          this._handleUp(t.identifier);
          break;
        }
      }
    };
    window.addEventListener('touchend', endTouch, { passive: true });
    window.addEventListener('touchcancel', endTouch, { passive: true });
  }
}
