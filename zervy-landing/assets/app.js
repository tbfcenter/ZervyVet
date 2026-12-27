(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. Mobile Navigation Drawer */
  const menuBtn = document.querySelector('[data-menu-toggle]');
  const drawer = document.querySelector('[data-mobile-drawer]');
  const closeDrawer = () => {
    if (!menuBtn || !drawer) return;
    drawer.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
  };
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeDrawer);
    });
  }

  /* 2. Focused Single-Step Mini-OPD Simulator */
  const stepTabs = Array.from(document.querySelectorAll('.step-tab'));
  const stagePanels = Array.from(document.querySelectorAll('.stage-panel'));
  const btnVoice = document.getElementById('btn-voice');
  const voiceTranscript = document.getElementById('voice-transcript');
  const soapS = document.getElementById('soap-s');
  const soapO = document.getElementById('soap-o');
  const soapA = document.getElementById('soap-a');
  const soapP = document.getElementById('soap-p');
  const statusSoap = document.getElementById('status-soap');

  const btnAmox = document.getElementById('btn-drug-amox');
  const btnEnro = document.getElementById('btn-drug-enro');
  const safetyBox = document.getElementById('safety-box');
  const safetyTitle = document.getElementById('safety-title');
  const safetyDesc = document.getElementById('safety-desc');
  const statusSafety = document.getElementById('status-safety');
  const btnToStep3 = document.getElementById('btn-to-step3');
  const extraRuleBtns = Array.from(document.querySelectorAll('.rule-link'));

  const btnPos = document.getElementById('btn-pos');
  const statusStock = document.getElementById('status-stock');
  const statusPos = document.getElementById('status-pos');
  const recDrug = document.getElementById('rec-drug');
  const recStock = document.getElementById('rec-stock');
  const recLedger = document.getElementById('rec-ledger');
  const btnReset = document.getElementById('sim-reset');

  const EXTRA_RULES = {
    'cat-para': {
      state: 'critical',
      title: 'ห้ามใช้เด็ดขาดในแมว: Paracetamol / Acetaminophen',
      desc: 'เสี่ยงภาวะ Methemoglobinemia และตับวายเฉียบพลันถึงชีวิตในแมว ระบบจะเตือนทันทีที่เลือกยา'
    },
    'collie-iver': {
      state: 'critical',
      title: 'ระวังยีน MDR1 ในสายพันธุ์ Collie: Ivermectin',
      desc: 'สุนัขกลุ่ม Collie, Sheltie และ Australian Shepherd มีความเสี่ยงพิษต่อระบบประสาทจากยาตระกูล Ivermectin'
    },
    'nsaid-steroid': {
      state: 'critical',
      title: 'ห้ามใช้ร่วมกัน: NSAID + Corticosteroid',
      desc: 'การสั่ง Meloxicam ร่วมกับ Prednisolone เพิ่มความเสี่ยงแผลและเลือดออกในทางเดินอาหารอย่างรุนแรง'
    }
  };

  let voiceTimer = null;
  let state = {
    step: 1,
    soapDone: false,
    safeDrug: false,
    posDone: false
  };

  const setStep = (num) => {
    state.step = num;
    stepTabs.forEach((tab) => {
      const isCurrent = Number(tab.dataset.step) === num;
      tab.classList.toggle('is-active', isCurrent);
      tab.setAttribute('aria-selected', String(isCurrent));
    });
    stagePanels.forEach((panel, idx) => {
      const show = idx + 1 === num;
      panel.hidden = !show;
      panel.classList.toggle('is-active', show);
    });
  };

  const syncStepMarks = () => {
    const t1 = document.getElementById('tab-step-1');
    const t2 = document.getElementById('tab-step-2');
    const t3 = document.getElementById('tab-step-3');
    if (t1) t1.classList.toggle('is-done', state.soapDone);
    if (t2) t2.classList.toggle('is-done', state.safeDrug);
    if (t3) t3.classList.toggle('is-done', state.posDone);
  };

  stepTabs.forEach((tab) => {
    tab.addEventListener('click', () => setStep(Number(tab.dataset.step)));
  });

  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      setStep(Number(btn.dataset.goto));
    });
  });

  if (btnVoice) {
    btnVoice.addEventListener('click', () => {
      if (voiceTimer) clearInterval(voiceTimer);
      const fullText = 'โมจิ กระต่าย 1.6 กิโล ซึม ไม่กินหญ้า 1 วัน อุณหภูมิ 38.5 ชีพจร 100 สงสัยทางเดินอาหารอืด';
      const fillSoap = () => {
        voiceTranscript.textContent = fullText;
        soapS.textContent = 'ซึม ไม่กินหญ้ามา 1 วัน';
        soapO.textContent = 'นน. 1.6 กก. · อุณหภูมิ 38.5°C · ชีพจร 100 bpm';
        soapA.textContent = 'สงสัยภาวะทางเดินอาหารอืดในกระต่าย';
        soapP.textContent = 'พิจารณาให้ยาปฏิชีวนะที่ปลอดภัยกับกระต่ายและติดตามอาการ';
        statusSoap.textContent = 'สถานะ: แยกข้อมูลเข้า S / O / A / P แล้ว';
        btnVoice.textContent = 'แยกเข้า SOAP แล้ว';
        btnVoice.classList.add('is-done');
        state.soapDone = true;
        syncStepMarks();
      };

      if (reducedMotion) {
        fillSoap();
        return;
      }

      let i = 0;
      voiceTranscript.textContent = '';
      btnVoice.disabled = true;
      voiceTimer = setInterval(() => {
        i += 4;
        voiceTranscript.textContent = fullText.slice(0, i);
        if (i >= fullText.length) {
          clearInterval(voiceTimer);
          voiceTimer = null;
          btnVoice.disabled = false;
          fillSoap();
        }
      }, 22);
    });
  }

  const clearExtraActive = () => {
    extraRuleBtns.forEach((b) => b.classList.remove('is-active'));
  };

  const applyRabbitDrug = (kind) => {
    clearExtraActive();
    if (kind === 'amox') {
      btnAmox.classList.add('is-danger');
      btnEnro.classList.remove('is-safe');
      safetyBox.dataset.state = 'critical';
      safetyTitle.textContent = 'ห้ามใช้แบบกินในกระต่าย/สัตว์ฟันแทะ';
      safetyDesc.textContent = 'เสี่ยงทำลายแบคทีเรียในทางเดินอาหาร (Dysbiosis / Enterotoxemia) ระบบระงับการส่งคิดเงินจนกว่าจะเปลี่ยนยา';
      statusSafety.textContent = 'สถานะ: เตือนยาห้ามใช้ (ระงับขั้นที่ 3)';
      state.safeDrug = false;
      state.posDone = false;
      btnToStep3.disabled = true;
      btnPos.disabled = true;
      btnPos.classList.remove('is-done');
      btnPos.textContent = 'ส่งหน้าการเงิน & ตัดสต๊อก';
      statusStock.textContent = '120.0 cc';
      recDrug.textContent = 'ระงับไว้: พบยาห้ามใช้ในกระต่าย';
      recStock.textContent = 'Enrofloxacin คงเหลือ 120.0 cc';
      recLedger.textContent = 'กรุณาเปลี่ยนยาในขั้นที่ 2 ก่อน';
      statusPos.textContent = 'สถานะ: ระงับการส่งคิดเงิน';
    } else {
      btnAmox.classList.remove('is-danger');
      btnEnro.classList.add('is-safe');
      safetyBox.dataset.state = 'safe';
      safetyTitle.textContent = 'ผ่านการคัดกรองเบื้องต้น (Enrofloxacin 1.6 กก.)';
      safetyDesc.textContent = 'ไม่พบข้อห้ามตามชนิดสัตว์ สายพันธุ์เสี่ยง หรือประวัติแพ้ยา พร้อมส่งไปตัดสต๊อกและออกบิล';
      statusSafety.textContent = 'สถานะ: ผ่านคัดกรองแล้ว';
      state.safeDrug = true;
      btnToStep3.disabled = false;
      btnPos.disabled = false;
      recDrug.textContent = 'Enrofloxacin (คำนวณโดสตามน้ำหนัก 1.6 กก.)';
      recStock.textContent = 'Enrofloxacin รอตัด 0.5 cc จาก 120.0 cc';
      recLedger.textContent = 'พร้อมส่งยอดไปหน้าเคาน์เตอร์';
      statusPos.textContent = 'สถานะ: พร้อมส่งหน้าการเงิน';
    }
    syncStepMarks();
  };

  if (btnAmox) btnAmox.addEventListener('click', () => applyRabbitDrug('amox'));
  if (btnEnro) btnEnro.addEventListener('click', () => applyRabbitDrug('enro'));

  extraRuleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const rule = EXTRA_RULES[btn.dataset.rule];
      if (!rule) return;
      clearExtraActive();
      btn.classList.add('is-active');
      btnAmox.classList.remove('is-danger');
      btnEnro.classList.remove('is-safe');
      safetyBox.dataset.state = rule.state;
      safetyTitle.textContent = rule.title;
      safetyDesc.textContent = rule.desc;
      statusSafety.textContent = 'สถานะ: แสดงตัวอย่างกฎเตือนยาเพิ่มเติม';
    });
  });

  if (btnPos) {
    btnPos.addEventListener('click', () => {
      if (!state.safeDrug) return;
      state.posDone = true;
      statusStock.textContent = '119.5 cc · พร้อมออกบิล';
      recStock.textContent = 'ตัดคลังแล้ว -0.5 cc (คงเหลือ 119.5 cc · ลงบัญชี ข.ย.)';
      recLedger.textContent = 'ส่งยอดหน้าเคาน์เตอร์ และอัปเดต ภ.พ.30 / สมุดวัคซีนอัตโนมัติ';
      statusPos.textContent = 'สถานะ: ส่งหน้าการเงินและตัดสต๊อกแล้ว';
      btnPos.textContent = 'ส่งหน้าการเงินแล้ว';
      btnPos.classList.add('is-done');
      syncStepMarks();
    });
  }

  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (voiceTimer) {
        clearInterval(voiceTimer);
        voiceTimer = null;
      }
      state = { step: 1, soapDone: false, safeDrug: false, posDone: false };
      voiceTranscript.textContent = 'กดปุ่มจำลองบันทึกเสียงเพื่อดูตัวอย่างเสียงคุณหมอในห้องตรวจ';
      soapS.textContent = 'รอรับเสียงพูด...';
      soapO.textContent = 'รอรับค่าตรวจร่างกาย...';
      soapA.textContent = 'รอประเมินอาการ...';
      soapP.textContent = 'รอแผนการรักษา...';
      statusSoap.textContent = 'สถานะ: รอบันทึกเสียง';
      btnVoice.disabled = false;
      btnVoice.textContent = 'จำลองบันทึกเสียง';
      btnVoice.classList.remove('is-done');

      btnAmox.classList.remove('is-danger');
      btnEnro.classList.remove('is-safe');
      clearExtraActive();
      safetyBox.dataset.state = 'idle';
      safetyTitle.textContent = 'รอเลือกยา';
      safetyDesc.textContent = 'ลองกดสั่ง Amoxicillin แบบกิน เพื่อดูการแจ้งเตือนยาห้ามใช้ในกระต่าย';
      statusSafety.textContent = 'สถานะ: ยังไม่สั่งยา';
      btnToStep3.disabled = true;

      btnPos.disabled = true;
      btnPos.textContent = 'ส่งหน้าการเงิน & ตัดสต๊อก';
      btnPos.classList.remove('is-done');
      statusStock.textContent = '120.0 cc';
      recDrug.textContent = 'รอเลือกยาที่ปลอดภัยในขั้นที่ 2';
      recStock.textContent = 'Enrofloxacin คงเหลือ 120.0 cc';
      recLedger.textContent = 'รอกดส่งหน้าการเงิน';
      statusPos.textContent = 'สถานะ: รอยืนยันรายการ';

      setStep(1);
      syncStepMarks();
    });
  }

  /* 3. Chapter Screenshot Switchers (09:22 & 18:00) */
  document.querySelectorAll('[data-swap-target]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetId = tab.dataset.swapTarget;
      const img = document.getElementById(targetId);
      const cap = document.getElementById('cap-' + targetId);
      if (!img) return;
      const group = tab.parentElement;
      if (group) {
        group.querySelectorAll('[data-swap-target]').forEach((b) => {
          b.classList.remove('is-active');
          b.setAttribute('aria-selected', 'false');
        });
      }
      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      img.src = tab.dataset.src;
      img.alt = tab.dataset.alt || img.alt;
      if (cap && tab.dataset.cap) cap.textContent = tab.dataset.cap;
    });
  });

  /* 4. Clinic Mode Switch (Compact vs Hospital) */
  const modeBtns = Array.from(document.querySelectorAll('[data-mode]'));
  const optionalItems = Array.from(document.querySelectorAll('#menu-pills [data-optional="true"]'));
  const modeDesc = document.getElementById('mode-desc');
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const compact = btn.dataset.mode === 'compact';
      modeBtns.forEach((b) => {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      optionalItems.forEach((li) => li.classList.toggle('is-dimmed', compact));
      if (modeDesc) {
        modeDesc.textContent = compact
          ? 'ซ่อนแผนกที่ยังไม่เปิดใช้ เช่น IPD อาบน้ำ-ตัดขน และฝากเลี้ยง ให้หน้าจอคล่องตา แล้วค่อยเปิดเพิ่มเมื่อร้านโต'
          : 'เปิดใช้งานครบทุกแผนกทั้งสัตว์ป่วยใน IPD อาบน้ำ-ตัดขน ฝากเลี้ยง แล็บ และบัญชีภาษีสำหรับโรงพยาบาลสัตว์';
      }
    });
  });

  /* 5. FAQ Accordion */
  document.querySelectorAll('.faq-q').forEach((btn) => {
    btn.addEventListener('click', () => {
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!expanded));
      const panel = btn.nextElementSibling;
      if (panel) panel.hidden = expanded;
    });
  });

  /* 6. Accessible Fullscreen Lightbox */
  const lightbox = document.getElementById('screen-lightbox');
  const lbImg = document.getElementById('lightbox-img');
  const lbCap = document.getElementById('lightbox-cap');
  const lbClose = document.getElementById('lightbox-close');
  let lastTrigger = null;

  const openLightbox = (imgEl, triggerEl) => {
    if (!lightbox || !lbImg || !imgEl) return;
    lastTrigger = triggerEl || null;
    lbImg.src = imgEl.getAttribute('src');
    lbImg.alt = imgEl.getAttribute('alt') || '';
    if (lbCap) {
      const capEl = document.getElementById('cap-' + imgEl.id);
      lbCap.textContent = capEl ? capEl.textContent : imgEl.alt;
    }
    lightbox.hidden = false;
    if (lbClose) lbClose.focus();
  };

  const closeLightbox = () => {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    if (lbImg) lbImg.removeAttribute('src');
    if (lastTrigger) lastTrigger.focus();
  };

  document.querySelectorAll('[data-lightbox-trigger]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const img = document.getElementById(btn.dataset.lightboxTrigger);
      openLightbox(img, btn);
    });
  });

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lightbox) {
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) closeLightbox();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
      closeDrawer();
    }
  });

  /* 7. Subtle One-Shot Reveal */
  const reveals = Array.from(document.querySelectorAll('.reveal'));
  if (reducedMotion || !('IntersectionObserver' in window)) {
    reveals.forEach((el) => el.classList.add('is-visible'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );
    reveals.forEach((el) => io.observe(el));
  }
})();
