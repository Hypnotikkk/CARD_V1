    "use strict";

    // ====== CONFIG ======
  //  const REDIRECT_URL = "https://www.thebelgiantouch.com/"; // <-- change ici
    const AFTER_VANISH_MS = 3000;

    // "tirer fort": si le doigt sort de l'écran au-delà de ce seuil (px) => vanish
    const ESCAPE_MARGIN_PX = 0;

    // force d'inclinaison (px / frame environ)
    const TILT_STRENGTH = 0.55; // augmente si tu veux que ça bouge plus vite

    // clamp pour rotation (deg)
    const ROT_MAX = 10;

    // ====== DOM ======
    const stage = document.getElementById("stage");
    const hint = document.getElementById("hint");
    const card = document.getElementById("card");
    const tiny = document.getElementById("tiny");

    // ====== STATE ======
    let started = false;
    let vanished = false;

    // position (px) top-left
    let x = 0, y = 0;

    // pour drag
    let dragging = false;
    let pointerId = null;
    let offsetX = 0, offsetY = 0;

    // vitesse (pour "réactivité")
    let lastMoveT = 0;
    let lastMoveX = 0;
    let lastMoveY = 0;
    let vX = 0, vY = 0;

    // tilt
    let tiltGamma = 0; // gauche/droite
    let tiltBeta = 0;  // avant/arrière (optionnel)
    let rafId = null;

    function clamp(v, min, max) {
      return Math.max(min, Math.min(max, v));
    }

    function getStageRect() {
      return stage.getBoundingClientRect();
    }

    function getCardSize() {
        // offsetWidth/offsetHeight ne bougent pas avec scale/rotate (contrairement à getBoundingClientRect)
        return { w: card.offsetWidth, h: card.offsetHeight };
    }


    function centerCard() {
        const s = getStageRect();
        const { w, h } = getCardSize();

        x = (s.width - w) / 2;
        y = (s.height - h) / 2;
        vX = 0; vY = 0;
        render();
    }


    function render() {
      // rotation + scale selon vitesse
      const speed = Math.hypot(vX, vY);
      const rot = clamp(vX * 0.12, -ROT_MAX, ROT_MAX);
      const scale = clamp(1 + speed * 0.0012, 1, 1.06);

      card.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) scale(${scale})`;
      // tiny.textContent = `gamma:${tiltGamma.toFixed(1)} x:${x.toFixed(0)} y:${y.toFixed(0)} v:${speed.toFixed(1)}`;
    }

    function clampToBounds() {
      const s = getStageRect();
      const { w, h } = getCardSize();

      x = clamp(x, 0, s.width - w);
      y = clamp(y, 0, s.height - h);
    }

    function isDraggedBeyondScreen(clientX, clientY) {
        const s = getStageRect();
        const lx = clientX - s.left; // coordonnées locales dans la stage
        const ly = clientY - s.top;

        return (
            lx < -ESCAPE_MARGIN_PX ||
            ly < -ESCAPE_MARGIN_PX ||
            lx > s.width + ESCAPE_MARGIN_PX ||
            ly > s.height + ESCAPE_MARGIN_PX
        );
    }


    function vanishAndRedirect() {
      if (vanished) return;
      vanished = true;

      // stop loop
      if (rafId) cancelAnimationFrame(rafId);

      card.classList.add("vanish");

      setTimeout(() => {
        window.location.href = REDIRECT_URL;
      }, AFTER_VANISH_MS);
    }

    // ====== Device Orientation (inclinaison) ======
    function onOrientation(e) {
      // gamma: -90..90 (gauche/droite)
      tiltGamma = (typeof e.gamma === "number") ? e.gamma : 0;
      // beta: -180..180 (avant/arrière)
      tiltBeta = (typeof e.beta === "number") ? e.beta : 0;
    }

    async function requestMotionPermissionIfNeeded() {
      // iOS demande une permission via geste utilisateur
      const needsPermission =
        typeof DeviceMotionEvent !== "undefined" &&
        typeof DeviceMotionEvent.requestPermission === "function";

      if (!needsPermission) return;

      try {
        const res = await DeviceMotionEvent.requestPermission();
        // Si refusé, pas grave: on continue juste sans tilt
      } catch (_) {}
    }

    function startTiltLoop() {
      const loop = () => {
        if (!started || vanished) return;

        // applique un déplacement si on ne drag pas (ou très léger même en drag)
        const s = getStageRect();
        const { w, h } = getCardSize();

        // normalise gamma [-45..45] environ
        const gx = clamp(tiltGamma, -45, 45) / 45;

        // pousse en x
        x += gx * (TILT_STRENGTH * 10);

        // optionnel: un peu en y avec beta (décommente si tu veux)
        // const by = clamp(tiltBeta, -45, 45) / 45;
        // y += by * (TILT_STRENGTH * 6);

        // bordures
        x = clamp(x, 0, s.width - w);
        y = clamp(y, 0, s.height - h);

        // petite inertie visuelle
        vX *= 0.88;
        vY *= 0.88;

        render();
        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    }

    // ====== Start on tap ======
    stage.addEventListener("pointerdown", async (e) => {
      if (!started) {
        started = true;
        hint.classList.add("hidden");
        card.classList.add("visible");

        // permission iOS pour tilt
        await requestMotionPermissionIfNeeded();

        // init position (après que l'image ait une taille)
        // petit timeout pour laisser le layout se stabiliser
        setTimeout(() => {
          centerCard();
          window.addEventListener("deviceorientation", onOrientation, true);
          startTiltLoop();
        }, 0);

        return;
      }

      if (vanished) return;

      // commence drag sur la carte seulement
      // (si tu veux drag même quand on touche ailleurs, enlève ce if)
      if (e.target !== card) return;

      dragging = true;
      pointerId = e.pointerId;
      card.setPointerCapture(pointerId);

      const cardRect = card.getBoundingClientRect();
      const s = getStageRect();
        offsetX = (e.clientX - s.left) - (cardRect.left - s.left);
        offsetY = (e.clientY - s.top)  - (cardRect.top  - s.top);


      // reset vitesse
      lastMoveT = performance.now();
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;
      vX = 0; vY = 0;
    });

    stage.addEventListener("pointermove", (e) => {
      if (!started || vanished) return;
      if (!dragging || e.pointerId !== pointerId) return;

      // "tirer fort" : si le doigt sort de l'écran => vanish
      if (isDraggedBeyondScreen(e.clientX, e.clientY)) {
        dragging = false;
        try { card.releasePointerCapture(pointerId); } catch (_) {}
        vanishAndRedirect();
        return;
      }

      const s = getStageRect();
      const { w, h } = getCardSize();

        const lx = e.clientX - s.left; // local X dans stage
        const ly = e.clientY - s.top;  // local Y dans stage

        x = lx - offsetX;
        y = ly - offsetY;


      // bordures: on bloque dans l'écran
      x = clamp(x, 0, s.width - w);
      y = clamp(y, 0, s.height - h);

      // calc vitesse pour effet "réactif"
      const t = performance.now();
      const dt = Math.max(1, t - lastMoveT);
      vX = (e.clientX - lastMoveX) / dt * 16; // approx per frame
      vY = (e.clientY - lastMoveY) / dt * 16;

      lastMoveT = t;
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;

      render();
    });

    stage.addEventListener("pointerup", (e) => {
      if (!started || vanished) return;
      if (e.pointerId !== pointerId) return;
      dragging = false;
      try { card.releasePointerCapture(pointerId); } catch (_) {}
      pointerId = null;

      // amortit l'effet
      vX *= 0.5;
      vY *= 0.5;
      render();
    });

    stage.addEventListener("pointercancel", (e) => {
      if (e.pointerId !== pointerId) return;
      dragging = false;
      pointerId = null;
    });

    // si orientation change / resize: on recentre si pas commencé, sinon on clamp
    window.addEventListener("resize", () => {
      if (!started) return;
      clampToBounds();
      render();
    });

    // Précharge l'image et centre quand prêt (utile selon appareils)
    const img = new Image();
    img.src = "card.png";
    img.onload = () => {
      // rien: la carte apparaît après start
    };