document.addEventListener('DOMContentLoaded', () => {
  // --- 1. 定数・初期設定 ---
  const STORAGE_KEYS = {
    USER_RECORDS: 'kokoro_user_records',
    USER_DRAFT: 'kokoro_user_draft',
    STAFF_FEEDBACK: 'kokoro_staff_feedback'
  };

  const DEMO_USER = { userId: 'U001', userName: '山田 花子' };
  const DEMO_STAFF = { staffId: 'S001', staffName: '田中 職員' };

  // --- 2. 初期化処理 ---
  setupScreenSwitcher();
  setupSingleSelect();
  setupUserForm();
  setupStaffForm();
  renderSessionLabels();
  populateStaffWeekOptions();
  renderStaffDataIfExists();

  // ログイン情報の表示更新
  function renderSessionLabels() {
    const currentUserDisplay = document.getElementById('currentUserDisplay');
    const currentStaffDisplay = document.getElementById('currentStaffDisplay');
    if (currentUserDisplay) currentUserDisplay.textContent = `${DEMO_USER.userName}（${DEMO_USER.userId}）`;
    if (currentStaffDisplay) currentStaffDisplay.textContent = `ログイン中の職員：${DEMO_STAFF.staffName}（${DEMO_STAFF.staffId}）`;
  }

  // --- 3. 画面切り替えロジック ---
  function setupScreenSwitcher() {
    const switchButtons = document.querySelectorAll('[data-screen-target]');
    const screens = document.querySelectorAll('.screen');
    const demoNavButtons = document.querySelectorAll('.demo-nav__btn');

    switchButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const targetId = button.dataset.screenTarget;
        if (!targetId) return;

        screens.forEach((screen) => {
          screen.classList.toggle('is-active', screen.id === targetId);
        });

        demoNavButtons.forEach((navBtn) => {
          navBtn.classList.toggle('is-active', navBtn.dataset.screenTarget === targetId);
        });

        // 職員画面に切り替わった際に最新データを反映
        if (targetId === 'screen-staff') {
          populateStaffWeekOptions();
          renderStaffDataIfExists();
          if (window.__kokoroStaffHooks?.loadFeedbackForSelection) {
            window.__kokoroStaffHooks.loadFeedbackForSelection();
          }
        }
      });
    });
  }

  // --- 4. フォーム部品の挙動 (チップ選択など) ---
  function setupSingleSelect() {
    const groups = document.querySelectorAll('.single-select, .segmented-control');
    groups.forEach((group) => {
      const inputName = group.dataset.name;
      const hiddenInput = document.getElementById(inputName);
      if (!hiddenInput) return;

      const buttons = group.querySelectorAll('[data-value]');
      buttons.forEach((button) => {
        button.addEventListener('click', () => {
          buttons.forEach((btn) => btn.classList.remove('is-selected'));
          button.classList.add('is-selected');
          hiddenInput.value = button.dataset.value || '';
          hiddenInput.dispatchEvent(new Event('change', { bubbles: true }));
          clearFieldError(inputName);
        });
      });
    });
  }

  function reflectSelectedState(inputName, value) {
    const group = document.querySelector(`[data-name="${inputName}"]`);
    if (!group) return;
    const buttons = group.querySelectorAll('[data-value]');
    buttons.forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.value === value);
    });
  }

  // --- 5. 利用者側フォーム処理 ---
  function setupUserForm() {
    const form = document.getElementById('userForm');
    if (!form) return;

    const recordDate = document.getElementById('recordDate');
    const freeNote = document.getElementById('freeNote');
    const btnSaveDraft = document.getElementById('btnSaveDraft');
    const btnSubmitRecord = document.getElementById('btnSubmitRecord');
    const btnAiSummary = document.getElementById('btnAiSummary');
    const userSubmitStatus = document.getElementById('userSubmitStatus');

    if (recordDate && !recordDate.value) recordDate.value = getTodayString();

    loadDraftIfExists();
    updateUserActionState();

    // 入力監視
    form.querySelectorAll('input, textarea, select').forEach(el => {
      el.addEventListener('input', () => {
        setSaveStatus('未保存');
        updateUserActionState();
      });
    });

    // 一時保存
    if (btnSaveDraft) {
      btnSaveDraft.addEventListener('click', () => {
        const draft = collectUserFormData();
        localStorage.setItem(STORAGE_KEYS.USER_DRAFT, JSON.stringify(draft));
        setSaveStatus('一時保存済み');
        showToast('一時保存しました');
        updateUserActionState();
      });
    }

    // AI要約（擬似）
    if (btnAiSummary) {
      btnAiSummary.addEventListener('click', () => {
        const note = freeNote.value.trim();
        if (!note) return showToast('メモを入力してください');
        
        const summary = generateAiSummaryFromNote(note);
        document.getElementById('aiSummaryText').textContent = summary;
        document.getElementById('aiSummaryResult').hidden = false;
        showToast('AIが文章を整理しました');
      });
    }

    // 送信
    if (btnSubmitRecord) {
      btnSubmitRecord.addEventListener('click', () => {
        const errors = validateUserForm();
        if (errors.length > 0) return showUserErrors(errors);

        if (!confirm('この内容で記録を送信しますか？')) return;

        saveUserRecord(collectUserFormData());
        localStorage.removeItem(STORAGE_KEYS.USER_DRAFT);
        setSaveStatus('送信済み');
        if (userSubmitStatus) userSubmitStatus.textContent = '送信済み';
        showToast('記録を送信しました');
        updateUserActionState();
      });
    }

    function collectUserFormData() {
      const formData = new FormData(form);
      const data = Object.fromEntries(formData.entries());
      data.userId = DEMO_USER.userId;
      data.userName = DEMO_USER.userName;
      data.submittedAt = new Date().toISOString();
      return data;
    }

    function loadDraftIfExists() {
      const raw = localStorage.getItem(STORAGE_KEYS.USER_DRAFT);
      if (!raw) return;
      const draft = JSON.parse(raw);
      Object.keys(draft).forEach(key => {
        const el = document.getElementById(key);
        if (el) el.value = draft[key];
        reflectSelectedState(key, draft[key]);
      });
      setSaveStatus('一時保存あり');
    }

    function updateUserActionState() {
      const hasDate = !!recordDate.value;
      if (btnSubmitRecord) btnSubmitRecord.disabled = !hasDate;
      if (btnSaveDraft) btnSaveDraft.disabled = !hasDate;
      if (btnAiSummary) btnAiSummary.disabled = !freeNote.value.trim();
    }
  }

  // --- 6. 職員側確認画面処理 ---
  function setupStaffForm() {
    const staffUserSelect = document.getElementById('staffUserSelect');
    const staffWeekSelect = document.getElementById('staffWeekSelect');
    const btnGenerateComment = document.getElementById('btnGenerateComment');
    const btnSaveStaffComment = document.getElementById('btnSaveStaffComment');

    staffUserSelect?.addEventListener('change', refreshStaffView);
    staffWeekSelect?.addEventListener('change', refreshStaffView);

    function refreshStaffView() {
      renderStaffDataIfExists();
      loadFeedbackForSelection();
      updateStaffActionState();
    }

    if (btnGenerateComment) {
      btnGenerateComment.addEventListener('click', () => {
        const records = getFilteredStaffRecords();
        if (!records.length) return showToast('記録がありません');
        
        const draft = generateStaffCommentDraft(records, getUserNameById(staffUserSelect.value));
        document.getElementById('staffGoodPoint').value = draft.goodPoint;
        document.getElementById('staffUserComment').value = draft.userComment;
        document.getElementById('staffNextMemo').value = draft.nextMemo;
        showToast('コメント案を作成しました');
        updateStaffActionState();
      });
    }

    if (btnSaveStaffComment) {
      btnSaveStaffComment.addEventListener('click', () => {
        const feedback = {
          userId: staffUserSelect.value,
          weekValue: staffWeekSelect.value,
          goodPoint: document.getElementById('staffGoodPoint').value,
          userComment: document.getElementById('staffUserComment').value,
          nextMemo: document.getElementById('staffNextMemo').value,
          savedAt: new Date().toISOString()
        };
        saveStaffFeedback(feedback);
        showToast('コメントを保存しました');
      });
    }

    window.__kokoroStaffHooks = { 
      loadFeedbackForSelection,
      updateStaffActionState 
    };

    function updateStaffActionState() {
      const isSelected = staffUserSelect.value && staffWeekSelect.value;
      if (btnGenerateComment) btnGenerateComment.disabled = !isSelected;
      if (btnSaveStaffComment) btnSaveStaffComment.disabled = !isSelected;
    }

    function loadFeedbackForSelection() {
      const list = getStaffFeedbacks();
      const existing = list.find(f => f.userId === staffUserSelect.value && f.weekValue === staffWeekSelect.value);
      if (existing) {
        document.getElementById('staffGoodPoint').value = existing.goodPoint || '';
        document.getElementById('staffUserComment').value = existing.userComment || '';
        document.getElementById('staffNextMemo').value = existing.nextMemo || '';
        document.getElementById('staffCommentStatus').textContent = '保存済み';
      } else {
        ['staffGoodPoint', 'staffUserComment', 'staffNextMemo'].forEach(id => document.getElementById(id).value = '');
        document.getElementById('staffCommentStatus').textContent = '未入力';
      }
    }
  }

  // --- 7. データ表示・計算ユーティリティ ---
  function renderStaffDataIfExists() {
    const records = getFilteredStaffRecords();
    renderStaffSummary(records);
    renderDailyRecords(records);
    renderStaffAiSummary(records);
  }

  function renderStaffSummary(records) {
    const avgSleep = average(records.map(r => Number(r.sleepHours)));
    const missedMeals = records.reduce((acc, r) => acc + (r.breakfast === '食べていない' ? 1 : 0), 0);
    
    document.getElementById('avgSleepValue').textContent = records.length ? `${avgSleep.toFixed(1)}h` : '-';
    document.getElementById('recordCountValue').textContent = `${records.length}件`;
  }

  function renderDailyRecords(records) {
    const container = document.getElementById('dailyRecordsContainer');
    if (!container) return;
    container.innerHTML = records.map(r => `
      <details class="accordion-item">
        <summary>${r.recordDate} [${r.mood}]</summary>
        <div class="accordion-body">
          <p>体調: ${r.condition} / 睡眠: ${r.sleepHours}h</p>
          <p>メモ: ${r.freeNote || '(なし)'}</p>
        </div>
      </details>
    `).join('') || '<p class="helper-note">記録がありません</p>';
  }

  // --- 8. AI擬似ロジック (ここをカスタマイズ可能) ---
  function generateAiSummaryFromNote(note) {
    // 感情分析を模したシンプルなキーワード判定
    if (note.includes('疲れ') || note.includes('しんどい')) return `【AI整理】体調面に負荷を感じているようです。休息の優先を提案します。内容：${note}`;
    if (note.includes('楽しい') || note.includes('できた')) return `【AI整理】ポジティブな活動が記録されました。継続を支援しましょう。内容：${note}`;
    return `【AI整理】日常の活動が記録されました。変化の有無を確認してください。内容：${note}`;
  }

  function generateStaffCommentDraft(records, userName) {
    const lowSleep = records.some(r => Number(r.sleepHours) < 6);
    return {
      goodPoint: "毎日欠かさず記録を入力できている点が素晴らしいです。",
      userComment: `${userName}さん、今週も頑張りましたね。${lowSleep ? '睡眠が少ない日があったので、週末はゆっくり休んでください。' : '安定したリズムで過ごせています。'}`,
      nextMemo: lowSleep ? "睡眠不足の原因を面談で確認。" : "現在の好調な要因を維持できるよう支援。"
    };
  }

  // --- 9. 共通補助関数 ---
  function getFilteredStaffRecords() {
    const userId = document.getElementById('staffUserSelect')?.value;
    const weekVal = document.getElementById('staffWeekSelect')?.value;
    if (!userId || !weekVal) return [];
    const [start, end] = weekVal.split('_');
    return getUserRecords().filter(r => r.userId === userId && r.recordDate >= start && r.recordDate <= end);
  }

  function populateStaffWeekOptions() {
    const select = document.getElementById('staffWeekSelect');
    if (!select || select.options.length > 1) return;
    // デモ用に今週・先週・来週の選択肢を作成
    const today = new Date();
    for(let i=-1; i<=1; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + (i * 7));
      const range = getWeekRange(d);
      const opt = document.createElement('option');
      opt.value = `${range.start}_${range.end}`;
      opt.textContent = `${range.start} 〜 ${range.end}`;
      if(i === 0) opt.selected = true;
      select.appendChild(opt);
    }
  }

  function getWeekRange(date) {
    const d = new Date(date);
    const day = d.getDay() || 7;
    const monday = new Date(d.setDate(d.getDate() - day + 1));
    const sunday = new Date(d.setDate(d.getDate() + 6));
    return { start: toISO(monday), end: toISO(sunday) };
  }

  // LocalStorage 操作
  function getUserRecords() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_RECORDS) || '[]'); }
  function saveUserRecord(rec) {
    const list = getUserRecords();
    const idx = list.findIndex(r => r.userId === rec.userId && r.recordDate === rec.recordDate);
    if(idx >= 0) list[idx] = rec; else list.push(rec);
    localStorage.setItem(STORAGE_KEYS.USER_RECORDS, JSON.stringify(list));
  }
  function getStaffFeedbacks() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.STAFF_FEEDBACK) || '[]'); }
  function saveStaffFeedback(fb) {
    const list = getStaffFeedbacks();
    const idx = list.findIndex(f => f.userId === fb.userId && f.weekValue === fb.weekValue);
    if(idx >= 0) list[idx] = fb; else list.push(fb);
    localStorage.setItem(STORAGE_KEYS.STAFF_FEEDBACK, JSON.stringify(list));
  }

  // その他
  function average(arr) { return arr.length ? arr.reduce((a,b)=>a+b, 0)/arr.length : 0; }
  function toISO(date) { return date.toISOString().split('T')[0]; }
  function getTodayString() { return toISO(new Date()); }
  function setSaveStatus(txt) { document.getElementById('saveStatus').textContent = txt; }
  function clearFieldError(id) { /* 必要に応じてエラー表示を消す */ }
  function showToast(msg) {
    let t = document.getElementById('toast') || document.createElement('div');
    t.id = 'toast'; t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    t.hidden = false;
    setTimeout(() => t.hidden = true, 2500);
  }
  function validateUserForm() { return []; /* デモ用につき簡易化 */ }
  function getUserNameById(id) { return id === 'U001' ? '山田 花子' : '利用者'; }
  function renderStaffAiSummary(records) {
    const box = document.getElementById('staffAiSummary');
    if (!box) return;
    box.innerHTML = records.length 
      ? `<ul><li>平均睡眠 ${average(records.map(r=>Number(r.sleepHours))).toFixed(1)}h です。</li><li>気分の変動を確認してください。</li></ul>`
      : '記録がありません。';
  }
});
