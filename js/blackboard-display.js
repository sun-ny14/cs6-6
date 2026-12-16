// js/blackboard-display.js - 전자칠판 표시 화면
(function () {
    'use strict';

    const PERIODS = ['아침','1교시','2교시','3교시','4교시','점심시간','청소시간','5교시','6교시','하교'];
    const DEFAULTS = {
        '아침':{startTime:'08:00',endTime:'09:00',subject:'아침'},
        '1교시':{startTime:'09:00',endTime:'09:40',subject:'1교시'},
        '2교시':{startTime:'09:50',endTime:'10:30',subject:'2교시'},
        '3교시':{startTime:'10:40',endTime:'11:20',subject:'3교시'},
        '4교시':{startTime:'11:30',endTime:'12:10',subject:'4교시'},
        '점심시간':{startTime:'12:10',endTime:'13:00',subject:'점심시간'},
        '청소시간':{startTime:'13:00',endTime:'13:20',subject:'청소시간'},
        '5교시':{startTime:'13:20',endTime:'14:00',subject:'5교시'},
        '6교시':{startTime:'14:10',endTime:'14:50',subject:'6교시'},
        '하교':{startTime:'14:50',endTime:'18:00',subject:'하교'}
    };
    const state = {
        legacySchedule:{}, legacyNotice:'', periodTimes:{}, baseSchedule:{},
        weeklySchedules:{}, notices:{}, users:{}, checkins:{}, seatData:{},
        cleaningRoot:{}, assignments:{}, assignmentCompletions:{}, dismissalNotes:{},
        manualPeriodName:'', manualModeKey:'', authUser:null, canEdit:false, memoTimers:{},
        checkinPassword:null, dataReady:false, syncMessage:'전자칠판 자료를 연결하고 있습니다…', serverOffset:0,
        sourceFailed:false
    };

    // 배움공책 메모와 쉬는 시간 메모의 글자 크기. 이 기기에만 저장한다(localStorage).
    // 수업 중/쉬는 시간은 항상 둘 중 하나라 같은 설정을 같이 쓴다.
    const MEMO_FONT_LEVELS = [
        { label:'아주 작게', px:20 }, { label:'작게', px:26 }, { label:'중간', px:32 },
        { label:'크게', px:40 }, { label:'아주 크게', px:50 }
    ];
    const MEMO_FONT_KEY = 'bbMemoFontLevel';

    function readMemoFontLevel() {
        let raw;
        try { raw = localStorage.getItem(MEMO_FONT_KEY); }
        catch (error) { return 2; }
        // localStorage.getItem()이 아직 저장된 값이 없으면 null을 주는데, Number(null)은
        // NaN이 아니라 0이라 "저장 안 됨"이 그대로 레벨 0(아주 작게)으로 읽혀 버렸다.
        // 그 상태에서는 "가-" 버튼이 항상 disabled라 눌러도 반응이 없었다.
        if (raw === null) return 2;
        const saved = Number(raw);
        return Number.isInteger(saved) && saved >= 0 && saved < MEMO_FONT_LEVELS.length ? saved : 2;
    }

    function applyMemoFontLevel(level) {
        document.documentElement.style.setProperty('--memo-font', `${MEMO_FONT_LEVELS[level].px}px`);
    }

    function fontSizeControlHtml() {
        const level = readMemoFontLevel();
        return `<div class="font-size-ctrl" aria-label="메모 글자 크기 조절">`
            + `<button type="button" data-memo-font-step="-1" ${level<=0?'disabled':''}>가-</button>`
            + `<span>${escapeHtml(MEMO_FONT_LEVELS[level].label)}</span>`
            + `<button type="button" data-memo-font-step="1" ${level>=MEMO_FONT_LEVELS.length-1?'disabled':''}>가+</button>`
            + `</div>`;
    }

    // 쉬는 시간 메모는 Firebase에 저장하지 않고 이 기기(브라우저)에만 남긴다.
    const BREAK_MEMO_KEY = 'bbBreakMemo';
    function readBreakMemo() {
        try { return String(localStorage.getItem(BREAK_MEMO_KEY) || ''); }
        catch (error) { return ''; }
    }
    function saveBreakMemo(value) {
        try { localStorage.setItem(BREAK_MEMO_KEY, value); }
        catch (error) { /* 저장 실패해도 화면은 계속 쓸 수 있다 */ }
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
            .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }

    function noticeText(value) {
        if(value&&typeof value==='object'){
            if(typeof value.text==='string')return value.text;
            if(Array.isArray(value.items))return value.items.map(item=>String(item?.text||'')).filter(Boolean).join('\n');
        }
        return String(value||'');
    }

    function addDays(dateString, amount) {
        const date = new Date(`${dateString}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + amount);
        return date.toISOString().slice(0, 10);
    }

    function nextSchoolDay(dateString) {
        let next = addDays(dateString, 1);
        while ([0, 6].includes(new Date(`${next}T00:00:00Z`).getUTCDay())) {
            next = addDays(next, 1);
        }
        return next;
    }

    function mondayOf(dateString) {
        const day = new Date(`${dateString}T00:00:00Z`).getUTCDay();
        return addDays(dateString, day === 0 ? -6 : 1 - day);
    }

    function toMinutes(value) {
        const [hour, minute] = String(value || '').split(':').map(Number);
        return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null;
    }

    function koreanNow() {
        const shifted = new Date(Date.now() + state.serverOffset + 9 * 60 * 60 * 1000);
        return {
            date:shifted.toISOString().slice(0,10),
            hour:shifted.getUTCHours(), minute:shifted.getUTCMinutes(),
            second:shifted.getUTCSeconds(), day:shifted.getUTCDay()
        };
    }

    function pad(value) { return String(value).padStart(2, '0'); }
    function isClassPeriod(name) { return /^\d교시$/.test(name); }

    function updateEditPermission() {
        const authUser = state.authUser;
        const savedAdminEmail = typeof adminEmail !== 'undefined'
            ? String(adminEmail || '').trim().toLowerCase()
            : '';
        const loginEmail = String(authUser?.email || '').trim().toLowerCase();
        state.canEdit = Boolean(authUser && savedAdminEmail && loginEmail === savedAdminEmail);
    }

    function getSchedule(now) {
        const weekStart = mondayOf(now.date);
        const weekly = state.weeklySchedules?.[weekStart]?.[now.date] || {};
        const base = state.baseSchedule?.[String(now.day)] || {};
        const schedule = {};
        PERIODS.forEach(name => {
            const times = state.periodTimes[name] || {};
            schedule[name] = {
                ...DEFAULTS[name],
                ...(state.legacySchedule[name] || {}),
                ...(base[name] || {}),
                ...(weekly[name] || {}),
                startTime:times.startTime || state.legacySchedule[name]?.startTime || DEFAULTS[name].startTime,
                endTime:times.endTime || state.legacySchedule[name]?.endTime || DEFAULTS[name].endTime
            };
        });
        // 하교 시작: 관리 화면에서 직접 입력한 시각이 있으면 그 시각. 없으면, 수업을 뺀 날에 한해
        // 남은 일정이 끝나는 시각(기본 하교 시간보다 이르면)으로 앞당긴다.
        const dismissal = schedule['하교'];
        if (dismissal) {
            const own = /^\d{1,2}:\d{2}$/.test(String(dismissal.dismissalStart || '')) ? dismissal.dismissalStart : '';
            if (own) {
                dismissal.startTime = own;
            } else if (PERIODS.some(name => name !== '하교' && schedule[name].removed === true)) {
                const ends = PERIODS.filter(name => name !== '하교' && schedule[name].removed !== true)
                    .map(name => toMinutes(schedule[name].endTime)).filter(Number.isFinite);
                const lastEnd = ends.length ? Math.max(...ends) : null;
                if (lastEnd !== null && lastEnd < toMinutes(dismissal.startTime)) dismissal.startTime = `${pad(Math.floor(lastEnd / 60))}:${pad(lastEnd % 60)}`;
            }
            if (toMinutes(dismissal.endTime) <= toMinutes(dismissal.startTime)) dismissal.endTime = '23:59';
        }
        return schedule;
    }

    function getTimeline(schedule) {
        return PERIODS.map(name => {
            const data = schedule[name];
            return { name, ...data, start:toMinutes(data.startTime), end:toMinutes(data.endTime) };
        }).filter(item => item.removed !== true && item.start !== null && item.end !== null && item.end > item.start);
    }

    function getMode(nowMinutes, schedule) {
        const timeline = getTimeline(schedule);
        // 하교는 하루의 마지막 화면이다. 하교 시작 시간이 지나면 끝나는 시간과 상관없이
        // 그날은 계속 하교 화면에 머문다(쉬는 시간 등 다른 화면으로 넘어가지 않는다).
        const dismissal = timeline.find(item => item.name === '하교');
        if (dismissal && nowMinutes >= dismissal.start) return { type:'period', active:dismissal, timeline };
        const active = timeline.find(item => nowMinutes >= item.start && nowMinutes < item.end);
        if (active) return { type:'period', active, timeline };
        const next = timeline.find(item => item.start > nowMinutes);
        if (next) return { type:'break', next, minutesUntil:next.start - nowMinutes, timeline };
        return { type:'finished', timeline };
    }

    function modeKey(now, mode) {
        const period = mode.active || mode.next;
        return `${now.date}/${mode.type}/${period?.name || ''}/${period?.start || 0}/${period?.end || 0}`;
    }

    function getCheckedNames(today) {
        const checked = new Set();
        Object.values(state.checkins || {}).forEach(value => {
            const item = value || {};
            const date = String(item.date || item.checkinDate || '').slice(0,10);
            const name = String(item.name || item.user || item.userName || '').trim();
            const category=String(item.category||item.status||'').trim();
            const result=String(item.result||item.reason||'').trim();
            const absent=category==='결석'||result.includes('결석');
            const attended=!absent&&(
                item.attended===true||category==='정상'||category==='지각'||
                category==='조퇴'||result==='등교'||result.includes('정상')||
                result.includes('지각')||result.includes('조퇴')||
                (!category&&!result&&item.attended!==false)
            );
            if (date === today && name && attended) checked.add(name);
        });
        return checked;
    }

    function periodNumber(value) {
        const match = /^(\d+)/.exec(String(value || ''));
        return match ? Number(match[1]) : 0;
    }

    // 오늘 결석·조퇴 처리된 학생. 개인 사정이라 전체 화면에는 이름 옆 사유를 띄우지 않고,
    // 등교 안 됨 목록·미완료 목록에서만 조용히 뺀다.
    function getExcusedNames(today) {
        const names = new Set();
        Object.values(state.checkins || {}).forEach(value => {
            const item = value || {};
            if (String(item.date || '').slice(0, 10) !== today) return;
            const name = String(item.name || '').trim();
            const category = String(item.category || '').trim();
            const result = String(item.result || '').trim();
            if (name && (category === '결석' || category === '조퇴' || result.includes('결석') || result.includes('조퇴'))) names.add(name);
        });
        return names;
    }

    // 청소·1인 1역 확인에서 빼는 학생: 결석·조퇴 + 5교시 이후에야 등교한 늦은 지각.
    function getCleaningExcludedNames(today) {
        const names = getExcusedNames(today);
        Object.values(state.checkins || {}).forEach(value => {
            const item = value || {};
            if (String(item.date || '').slice(0, 10) !== today) return;
            const name = String(item.name || '').trim();
            if (name && String(item.category || '').trim() === '지각' && periodNumber(item.fromPeriod) >= 5) names.add(name);
        });
        return names;
    }

    // 1인 1역이 정해졌는데 오늘 아직 확인이 안 된 학생 (번호순).
    function getRoleIncomplete(today, excluded) {
        const roles = state.roleAssignments || {};
        const cleaning = state.cleaningRoot?.[today] || {};
        return getRoster()
            .filter(student => roles[student.name] && !excluded.has(student.name) && !cleaning[student.name]?.roleDone)
            .map(student => ({ ...student, role: String(roles[student.name]) }));
    }

    function roleListHtml(list) {
        if (!list.length) return '<div class="number-list all-done">모두 확인했어요 🎉</div>';
        return '<div class="side-list">' + list.map(item =>
            '<div class="side-item"><b>' + item.number + '번</b> ' + escapeHtml(item.name) + '<small>' + escapeHtml(item.role) + '</small></div>'
        ).join('') + '</div>';
    }

    function getSeats() {
        const data = state.seatData || {};
        const config = data.config || {};
        const layout = data.layout || {};
        const rows = Number(config.rows || data.rows) || 6;
        const cols = Number(config.cols || data.cols) || 5;
        const seats = [];
        for (let row = 0; row < rows; row += 1) {
            for (let col = 0; col < cols; col += 1) {
                const key = `${row}-${col}`;
                const raw = layout[key] || layout[`seat-${row}-${col}`];
                const name = typeof raw === 'string'
                    ? raw.trim()
                    : String(raw && (raw.name || raw.studentName) || '').trim();
                seats.push({ row, col, key, name });
            }
        }
        return { rows, cols, seats };
    }

    function getStudentNumber(name) {
        const users=state.users||{};
        const direct=users[name]||{};
        const matched=direct?.name?direct:Object.values(users).find(user=>String(user?.name||'').trim()===name)||{};
        const number=Number(matched.number||matched.no||matched.studentNo);
        return Number.isFinite(number)&&number>0?number:null;
    }

    function getRoster() {
        const names=new Set();
        getSeats().seats.forEach(seat=>{if(seat.name)names.add(seat.name);});
        Object.entries(state.users||{}).forEach(([key,user])=>{const name=String(user?.name||key||'').trim();if(name&&name!=='총사령관'&&!name.includes('관리자')&&!name.includes('선생님'))names.add(name);});
        return Array.from(names).map(name=>({name,number:getStudentNumber(name)})).filter(student=>student.number!==null).sort((a,b)=>a.number-b.number);
    }

    function renderTimeline(activeName, schedule) {
        document.getElementById('timeline').innerHTML = PERIODS.filter(name => schedule[name].removed !== true).map(name => {
            const data = schedule[name];
            const manual = name === state.manualPeriodName;
            return `<button type="button" class="period-chip${name === activeName ? ' is-active' : ''}${manual ? ' is-manual' : ''}" data-period-name="${name}" title="클릭하여 ${name} 화면 보기"><strong>${escapeHtml(name)}</strong><span>${escapeHtml(data.startTime || '--:--')} · ${escapeHtml(data.subject || name)}</span></button>`;
        }).join('');
    }

    function renderViewerControls(autoActiveName) {
        const controls = document.getElementById('viewer-controls');
        if (state.manualPeriodName) {
            controls.innerHTML = `<strong>교사 수동 보기 · ${escapeHtml(state.manualPeriodName)}</strong><span>다음 수업·쉬는 시간이 되면 자동 전환으로 돌아갑니다.</span><button type="button" id="bb-return-auto">현재 시간 화면으로 돌아가기</button>`;
            controls.classList.add('manual');
        } else {
            controls.innerHTML = `<span>자동 전환 중${autoActiveName ? ` · 현재 ${escapeHtml(autoActiveName)}` : ''}</span><span>위 시간표를 클릭하면 점심·청소·수업 화면을 미리 볼 수 있습니다.</span>`;
            controls.classList.remove('manual');
        }
    }

    function renderNotice(today) {
        const notice = document.getElementById('notice-display');
        const hasDatedNotices = Object.keys(state.notices || {}).length > 0;
        const text = noticeText(
            hasDatedNotices ? (state.notices[today] || '') : (state.legacyNotice || '')
        ).trim();
        notice.classList.toggle('is-visible', Boolean(text));
        notice.querySelector('span').textContent = text;
    }

    function renderSeatGrid(mode, today, item) {
        const seatInfo = getSeats();
        const checked = getCheckedNames(today);
        const cleaning = state.cleaningRoot?.[today] || {};
        const excused = mode === 'morning' ? getExcusedNames(today) : getCleaningExcludedNames(today);
        let completed = 0;
        const cards = seatInfo.seats.map(seat => {
            if (!seat.name) return `<div class="seat empty"><span class="seat-number">${seat.row+1}-${seat.col+1}</span><span class="seat-name">빈자리</span></div>`;
            // 결석·조퇴·늦은 지각 학생은 색이나 문구 없이 중립 칸으로만 둔다(사유 비공개).
            if (excused.has(seat.name)) return `<article class="seat excused"><span class="seat-number">${seat.row+1}-${seat.col+1}</span><strong class="seat-name">${escapeHtml(seat.name)}</strong></article>`;
            // 오늘의 기분 이모지(학생이 비공개를 골랐으면 😶). 아침 등교판에만 보인다.
            const moodEmoji = mode === 'morning' ? String(state.moods?.[today]?.[seat.name] || '') : '';
            let good = false;
            let label = '';
            if (mode === 'morning') {
                good = checked.has(seat.name);
                label = good ? '등교 완료' : '미등교';
            } else {
                good = Boolean(cleaning[seat.name] && cleaning[seat.name].cleanDone);
                if (good) completed += 1;
                label = good ? '청소 확인 완료' : '확인 전';
            }
            return `<article class="seat ${good ? 'good' : mode === 'morning' ? 'bad' : 'wait'}"><span class="seat-number">${seat.row+1}-${seat.col+1}</span>${moodEmoji?`<span class="seat-mood" aria-label="오늘의 기분">${escapeHtml(moodEmoji)}</span>`:''}<strong class="seat-name">${escapeHtml(seat.name)}</strong><span class="seat-state">${label}</span></article>`;
        }).join('');
        const occupied = seatInfo.seats.filter(seat => seat.name && !excused.has(seat.name)).length;
        const goodCount = mode === 'morning'
            ? seatInfo.seats.filter(seat => seat.name && !excused.has(seat.name) && checked.has(seat.name)).length
            : completed;
        const badCount = Math.max(0, occupied - goodCount);
        const title = mode === 'morning' ? '아침 등교 확인' : '청소 확인';
        const guide = mode === 'morning' ? '자기 이름이 초록색인지 확인하세요.' : '자리 청소가 확인되면 초록색으로 바뀝니다.';
        // 오른쪽 패널: 아침에는 "등교 안 됨"(결석·조퇴 제외), 청소시간에는 "1인 1역 미확인".
        let sidePanel;
        let waitingBar = '';
        if (mode === 'morning') {
            const waiting = getRoster().filter(student => !excused.has(student.name) && !checked.has(student.name));
            // 안 온 학생은 자리판 위의 빨간 띠로 먼저 보여 준다(결석·조퇴는 넣지 않는다).
            waitingBar = waiting.length
                ? '<div class="waiting-bar"><b>등교 안 됨 ' + waiting.length + '명</b>'
                    + waiting.map(student => '<span class="waiting-chip">' + student.number + '번 ' + escapeHtml(student.name) + '</span>').join('') + '</div>'
                : '<div class="waiting-bar is-done"><b>모두 등교했어요 🎉</b></div>';
        } else {
            const roleWaiting = getRoleIncomplete(today, excused);
            sidePanel = '<aside class="side-panel"><h3>📌 1인 1역 미확인 <span>' + roleWaiting.length + '명</span></h3>' + roleListHtml(roleWaiting) + '</aside>';
        }
        const action=String(item?.action||'').trim();
        const code = state.checkinPassword;
        const currentCode = /^\d{4}$/.test(String(code?.password || ''));
        const passwordCard = mode === 'morning'
            ? `<section class="morning-password" aria-label="등교 암호"><span>등교 암호</span>${currentCode ? `<strong>${escapeHtml(code.password)}</strong>` : '<p>등교 암호를 준비하고 있습니다.</p>'}</section>` : '';
        if (mode === 'morning') {
            const clockNow = koreanNow();
            const clockText = pad(clockNow.hour) + ':' + pad(clockNow.minute) + ':' + pad(clockNow.second);
            const clockDate = new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', month:'long', day:'numeric', weekday:'long' })
                .format(new Date(Date.now() + state.serverOffset));
            return '<div class="seat-screen morning-layout">'
                + '<aside class="morning-side">'
                +   '<div class="morning-clock"><strong>' + clockText + '</strong><span>' + escapeHtml(clockDate) + '</span></div>'
                +   passwordCard
                +   (action ? '<div class="action morning-action">' + escapeHtml(action) + '</div>' : '')
                +   '<div class="summary-row"><span class="summary-pill good">완료 ' + goodCount + '명</span><span class="summary-pill ' + (badCount ? 'bad' : 'good') + '">미등교 ' + badCount + '명</span></div>'
                +   '<p class="morning-guide">' + guide + '</p>'
                + '</aside>'
                + '<section class="morning-main">' + waitingBar + '<div class="seat-grid compact morning" style="--seat-cols:' + seatInfo.cols + '">' + cards + '</div></section>'
                + '</div>';
        }
        return `<div class="seat-screen"><div class="state-kicker">${title}</div><h2 class="state-title">${guide}</h2>${passwordCard}${action?`<div class="action">${escapeHtml(action)}</div>`:''}<div class="summary-row"><span class="summary-pill good">완료 ${goodCount}명</span><span class="summary-pill ${badCount ? 'bad' : 'good'}">${mode === 'morning' ? '미등교' : '확인 전'} ${badCount}명</span></div><div class="seat-split"><div class="seat-grid compact" style="--seat-cols:${seatInfo.cols}">${cards}</div>${sidePanel}</div></div>`;
    }

    function renderLesson(item, today) {
        const subject = String(item.subject || item.name).trim();
        const action = String(item.action || '').trim();
        const note = String(item.learningNote || '').trim();
        const memoBody = state.canEdit
            ? `<textarea class="inline-memo-input" data-inline-learning-note="${escapeHtml(item.name)}" data-note-date="${today}" placeholder="여기에 바로 입력하세요. 입력을 멈추면 자동 저장됩니다.">${escapeHtml(note)}</textarea>`
            : `<div class="inline-memo-view${note ? '' : ' inline-memo-empty'}">${note ? escapeHtml(note) : '작성된 메모가 없습니다. 편집하려면 홈페이지에서 교사 로그인 후 전자칠판을 열어주세요.'}</div>`;
        return `<div class="state-kicker">${escapeHtml(item.name)} 수업 중</div><h2 class="state-title">${escapeHtml(subject)}</h2>${action ? `<div class="action">${escapeHtml(action)}</div>` : ''}<section class="inline-memo-card"><div class="inline-memo-head"><span>📖 배움공책 &amp; 메모</span>${fontSizeControlHtml()}${state.canEdit ? '<span class="inline-memo-status" data-memo-status>입력하면 자동 저장됩니다.</span>' : ''}</div>${memoBody}</section>`;
    }

    async function saveInlineMemo(textarea) {
        if (!state.canEdit || !textarea?.isConnected) return;
        const periodName = textarea.dataset.inlineLearningNote || '';
        const date = textarea.dataset.noteDate || koreanNow().date;
        const weekStart = mondayOf(date);
        const learningNote = String(textarea.value || '').trim();
        const status = textarea.closest('.inline-memo-card')?.querySelector('[data-memo-status]');
        state.weeklySchedules[weekStart] ||= {};
        state.weeklySchedules[weekStart][date] ||= {};
        state.weeklySchedules[weekStart][date][periodName] ||= {};
        Object.assign(state.weeklySchedules[weekStart][date][periodName], {
            learningNote,
            showLearningNote:Boolean(learningNote)
        });
        if (status) status.textContent = '저장 중...';
        try {
            const path = `blackboard/weeklySchedules/${weekStart}/${date}/${periodName}`;
            await db.ref(path).update({ learningNote, showLearningNote:Boolean(learningNote) });
            if (status?.isConnected) status.textContent = 'Firebase에 저장됨';
        } catch (error) {
            console.error('배움공책 & 메모 자동 저장 실패:', error);
            if (status?.isConnected) status.textContent = '저장 실패 · 로그인 상태 확인';
        }
    }

    function resizeInlineMemo(textarea) {
        if (!textarea?.style) return;
        textarea.style.height = 'auto';
        textarea.style.height = `${Math.max(235, textarea.scrollHeight)}px`;
    }

    function renderSimplePeriod(item) {
        const action = String(item.action || '').trim();
        const icon = item.name === '점심시간' ? '🍱' : '☀️';
        return `<div class="state-kicker">${escapeHtml(item.name)}</div><h2 class="state-title">${icon} ${escapeHtml(item.subject || item.name)}</h2>${action ? `<p class="state-subtitle simple-action">${escapeHtml(action)}</p>` : ''}`;
    }

    function numbersHtml(students) {
        if(!students.length)return '<div class="number-list all-done">없음 🎉</div>';
        return `<div class="number-list">${students.map(student=>`${student.number}번`).join(', ')}</div>`;
    }

    // 필수 과제 미완료 학생 번호 목록(하교·점심시간 화면에서 같이 쓴다).
    function dueAssignmentsHtml(roster) {
        const dueAssignments=Object.entries(state.assignments||{}).map(([id,item])=>{const completed=state.assignmentCompletions?.[id]||{};const targets=Array.isArray(item?.targetStudents)&&item.targetStudents.length?item.targetStudents:null;const incomplete=roster.filter(student=>(!targets||targets.includes(student.name))&&!completed[student.name]);return {id,item,incomplete};}).filter(entry=>entry.item&&entry.item.active!==false&&entry.item.required!==false&&entry.item.archived!==true&&entry.incomplete.length>0);
        const assignmentHtml=dueAssignments.length?dueAssignments.map(({item,incomplete})=>{
            return `<div class="task-due-item"><div class="task-due-title">${escapeHtml(item.title||'제목 없는 과제')} · 마감 ${escapeHtml(item.dueDate||'')}</div><div class="task-due-numbers">${incomplete.map(student=>`${student.number}번`).join(', ')}</div></div>`;
        }).join(''):'<div class="number-list all-done" style="font-size:32px">미완료 과제 없음</div>';
        return assignmentHtml;
    }

    function renderDismissal(today, item={}) {
        const roster=getRoster();
        const cleaning=state.cleaningRoot?.[today]||{};
        const cleaningExcluded=getCleaningExcludedNames(today);
        const cleaningIncomplete=roster.filter(student=>!cleaningExcluded.has(student.name)&&!Boolean(cleaning[student.name]?.cleanDone));
        const roleIncomplete=getRoleIncomplete(today,cleaningExcluded);
        const assignmentHtml=dueAssignmentsHtml(roster);
        const tomorrow = nextSchoolDay(today);
        const tomorrowText = noticeText(state.notices?.[tomorrow] || '').trim();
        const tomorrowCard = `<section class="dismissal-card tomorrow-notice"><h3>📅 내일 공지 <small>${escapeHtml(tomorrow)}</small></h3><div class="tomorrow-notice-text">${tomorrowText ? escapeHtml(tomorrowText) : '등록된 내일 공지가 없습니다.'}</div></section>`;
        // 전자칠판 관리에서 하교 시간에 입력한 '화면 안내 문구'를
        // 교사 전달사항의 기본값으로 사용한다. 당일 카드에서 직접 저장한
        // 전달사항이 있으면 그 값을 우선해 날짜별 수정도 유지한다.
        const scheduledMessage=String(item.action||'').trim();
        const savedMessage=String(state.dismissalNotes?.[today]?.teacherMessage||state.dismissalNotes?.[today]?.manualIncomplete||'').trim();
        const manual=savedMessage||scheduledMessage;
        const manualBody=state.canEdit?`<textarea class="dismissal-input" data-dismissal-note data-note-date="${today}" placeholder="하교 전 학생들에게 전달할 내용을 적으세요.">${escapeHtml(manual)}</textarea><div class="dismissal-status" data-dismissal-status>입력을 멈추면 자동 저장됩니다.</div>`:`<div class="dismissal-view">${manual?escapeHtml(manual):'전달사항 없음'}</div>`;
        return `<div class="dismissal-board"><div class="state-kicker">하교 시간</div><h2 class="state-title">🏠 하교합니다</h2><p class="state-subtitle">아래 번호의 학생은 할 일을 마치고 하교하세요.</p><div class="dismissal-grid rows"><div class="dismissal-top"><section class="dismissal-card clean merged"><h3>🧹 청소 · 📌 1인 1역 미확인</h3><div class="merged-label">청소 미완료</div>${numbersHtml(cleaningIncomplete)}<div class="merged-label">1인 1역 미확인</div>${roleListHtml(roleIncomplete)}</section><section class="dismissal-card task"><h3>📝 필수 과제 미완료</h3>${assignmentHtml}</section>${tomorrowCard}</div><section class="dismissal-card manual"><h3>📣 교사 전달사항</h3>${manualBody}</section></div></div></div>`;
    }

    // 점심시간: 필수 과제 미완료 학생과 교사 전달사항을 보여 준다.
    // 전자칠판 관리에서 점심시간에 적은 '화면 안내 문구'는 전달사항의 기본값이고,
    // 화면에서 직접 적어 저장한 내용(lunchMessage)이 있으면 그 값을 우선한다.
    function renderLunch(today, item={}) {
        const assignmentHtml=dueAssignmentsHtml(getRoster());
        const manual=String(state.dismissalNotes?.[today]?.lunchMessage||'').trim()||String(item.action||'').trim();
        const manualBody=state.canEdit?`<textarea class="dismissal-input" data-dismissal-note data-note-field="lunchMessage" data-note-date="${today}" placeholder="점심시간에 학생들에게 전달할 내용을 적으세요.">${escapeHtml(manual)}</textarea><div class="dismissal-status" data-dismissal-status>입력을 멈추면 자동 저장됩니다.</div>`:`<div class="dismissal-view">${manual?escapeHtml(manual):'전달사항 없음'}</div>`;
        return `<div class="dismissal-board"><div class="state-kicker">${escapeHtml(item.name)}</div><h2 class="state-title">🍱 ${escapeHtml(item.subject||item.name)}</h2><div class="dismissal-grid rows"><div class="dismissal-top lunch-top"><section class="dismissal-card manual"><h3>📣 교사 전달사항</h3>${manualBody}</section><section class="dismissal-card task"><h3>📝 필수 과제 미완료</h3><div class="lunch-task-row">${assignmentHtml}</div></section></div></div></div>`;
    }

    async function saveDismissalNote(textarea) {
        if(!state.canEdit||!textarea?.isConnected)return;
        const today=textarea.dataset.noteDate||koreanNow().date;const teacherMessage=String(textarea.value||'').trim();
        const field=textarea.dataset.noteField==='lunchMessage'?'lunchMessage':'teacherMessage';
        const status=textarea.closest('.dismissal-card')?.querySelector('[data-dismissal-status]');
        state.dismissalNotes[today]={...(state.dismissalNotes[today]||{}),[field]:teacherMessage};
        if(status)status.textContent='저장 중...';
        try{await db.ref(`blackboard/dismissalNotes/${today}/${field}`).set(teacherMessage||null);if(status?.isConnected)status.textContent='Firebase에 저장됨';}
        catch(error){console.error('하교 미완료 메모 저장 실패:',error);if(status?.isConnected)status.textContent='저장 실패 · 로그인 상태 확인';}
    }

    function renderBreak(mode, timeText) {
        const next = mode.next;
        const moving = isClassPeriod(next.name) && Boolean(next.isMovingClass);
        let message = '쉬는 시간입니다.';
        let tone = '';
        if (moving && mode.minutesUntil <= 5) {
            message = '이동수업입니다. 줄 서세요.';
            tone = 'move';
        } else if (isClassPeriod(next.name) && mode.minutesUntil <= 2) {
            message = '수업 준비하세요.';
            tone = 'prepare';
        }
        // 쉬는 시간 화면에도 다음 교시에 등록된 화면 안내 문구를 보여준다.
        // 별도의 쉬는 시간 전용 공지는 만들지 않고, 다음 교시 안내를 재사용한다.
        const nextAction = String(next.action || '').trim();
        const breakMemo = `<section class="break-memo-card"><div class="break-memo-head"><span>📝 쉬는 시간 메모</span>${fontSizeControlHtml()}</div><p class="break-memo-hint">이 메모는 이 기기(브라우저)에만 저장돼요. 새로고침해도 남지만, 다른 기기와는 공유되지 않아요.</p><textarea class="break-memo-input" data-break-memo placeholder="쉬는 시간에 바로 적어두세요. (예: 다음 시간 준비물, 깜빡하면 안 되는 것)">${escapeHtml(readBreakMemo())}</textarea></section>`;
        return `<div class="break-clock">${timeText.slice(0,5)}</div><div class="break-message ${tone}">${message}</div><div class="next-class">다음 시간 · ${escapeHtml(next.name)} ${escapeHtml(next.subject || next.name)} · ${escapeHtml(next.startTime)}</div>${nextAction ? `<div class="action">${escapeHtml(nextAction)}</div>` : ''}${breakMemo}`;
    }

    function periodHtml(item, now) {
        if (item.name === '아침') return renderSeatGrid('morning', now.date, item);
        if (item.name === '청소시간') return renderSeatGrid('cleaning', now.date, item);
        if (item.name === '하교') return renderDismissal(now.date,item);
        if (item.name === '점심시간') return renderLunch(now.date,item);
        if (isClassPeriod(item.name)) return renderLesson(item, now.date);
        return renderSimplePeriod(item);
    }

    function render() {
        const now = koreanNow();
        const schedule = getSchedule(now);
        const currentMinutes = now.hour * 60 + now.minute;
        const timeText = `${pad(now.hour)}:${pad(now.minute)}:${pad(now.second)}`;
        const dateText = new Intl.DateTimeFormat('ko-KR', {
            timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric', weekday:'long'
        }).format(new Date(Date.now() + state.serverOffset));
        document.getElementById('clock-display').textContent = timeText;
        document.getElementById('date-display').textContent = dateText;
        const syncStatus = document.getElementById('bb-sync-status');
        if (syncStatus) syncStatus.textContent = state.syncMessage;
        if (!state.dataReady) {
            document.getElementById('timeline').innerHTML = '';
            document.getElementById('viewer-controls').innerHTML = '';
            document.getElementById('notice-display').classList.remove('is-visible');
            document.getElementById('stage').innerHTML = '<div class="empty-message">전자칠판 자료를 기다리고 있습니다.</div>';
            return;
        }
        renderNotice(now.date);

        const mode = getMode(currentMinutes, schedule);
        const autoModeKey = modeKey(now, mode);
        if (state.manualPeriodName && state.manualModeKey !== autoModeKey) {
            state.manualPeriodName = '';
            state.manualModeKey = '';
        }
        const autoActiveName = mode.type === 'period' ? mode.active.name : '';
        const activeName = state.manualPeriodName || autoActiveName;
        renderTimeline(activeName, schedule);
        renderViewerControls(autoActiveName);
        const stage = document.getElementById('stage');
        const textarea = document.activeElement;
        const editingMemo = textarea?.matches?.('[data-inline-learning-note],[data-dismissal-note],[data-break-memo]');
        const viewKey = state.manualPeriodName
            ? `${now.date}/manual/${state.manualPeriodName}`
            : autoModeKey;

        // 입력 중에는 같은 화면만 유지한다. 교시·날짜가 바뀌면 저장 후 전환한다.
        if (editingMemo && stage.dataset.viewKey === viewKey) {
            // 쉬는 시간 메모 칸에 포커스가 가 있으면(다른 작업 중에도 포커스는 남아있다)
            // 화면 전체를 다시 그리지 않아 큰 시계가 멈춰 보였다. 메모는 그대로 두고
            // 시계 글자만 직접 갱신한다.
            if (textarea.dataset.breakMemo !== undefined) {
                const breakClock = stage.querySelector('.break-clock');
                if (breakClock) breakClock.textContent = timeText.slice(0, 5);
            }
            return;
        }
        // Firebase의 즉시 로컬 갱신이 render를 다시 호출해도 중복 저장하지 않는다.
        stage.dataset.viewKey = viewKey;
        if (editingMemo) {
            if (textarea.dataset.inlineLearningNote) {
                clearTimeout(state.memoTimers[textarea.dataset.inlineLearningNote]);
                saveInlineMemo(textarea);
            } else if (textarea.dataset.dismissalNote !== undefined) {
                clearTimeout(state.memoTimers.dismissal);
                saveDismissalNote(textarea);
            }
            // 쉬는 시간 메모는 로컬 저장이라 입력할 때마다 이미 저장되어 있어 여기서 더 할 일이 없다.
        }
        if (state.manualPeriodName) {
            const manual = getTimeline(schedule).find(item => item.name === state.manualPeriodName);
            stage.innerHTML = manual ? periodHtml(manual, now) : '<div class="empty-message">선택한 화면을 찾을 수 없습니다.</div>';
        } else if (mode.type === 'period') {
            stage.innerHTML = periodHtml(mode.active, now);
        } else if (mode.type === 'break') {
            stage.innerHTML = renderBreak(mode, timeText);
        } else {
            stage.innerHTML = renderDismissal(now.date,schedule['하교']);
        }
        resizeInlineMemo(stage.querySelector('[data-inline-learning-note]'));
    }

    const sourcePaths = {
        legacySchedule:'blackboard/schedule', legacyNotice:'blackboard/notice',
        periodTimes:'blackboard/periodTimes', baseSchedule:'blackboard/baseSchedule',
        weeklySchedules:'blackboard/weeklySchedules', notices:'blackboard/notices',
        // 전자칠판에는 공개용 최소 데이터만 연결한다. 큰 users/checkins 원본을
        // 매번 내려받지 않아도 좌석 이름과 출결 상태를 표시할 수 있다.
        users:'publicProfiles', checkins:'blackboardDisplay/data/checkins',
        seatData:'seatLayoutData', checkinPassword:'settings',
        cleaningRoot:'blackboardDisplay/data/cleaningRoot', roleAssignments:'blackboardDisplay/data/roleAssignments', moods:'blackboardDisplay/data/moods', assignments:'blackboard/assignments',
        assignmentCompletions:'blackboard/assignmentCompletions', dismissalNotes:'blackboard/dismissalNotes'
    };
    const editorSourceKeys = new Set([
        'legacySchedule', 'legacyNotice', 'periodTimes', 'baseSchedule',
        'weeklySchedules', 'notices', 'checkinPassword', 'assignments',
        'assignmentCompletions', 'dismissalNotes'
    ]);
    let sourceGeneration = 0;
    let sourceStops = [];

    function connectSources(user) {
        const generation = ++sourceGeneration;
        sourceStops.forEach(stop => stop());
        sourceStops = [];
        Object.keys(sourcePaths).forEach(key => state[key] = key === 'legacyNotice' ? '' : {});
        state.dataReady = false;
        state.manualPeriodName = '';
        state.manualModeKey = '';
        state.syncMessage = '전자칠판 자료를 연결하고 있습니다…';
        const subscribe = (path, receive, reject) => {
            const ref = db.ref(path);
            let stopped=false,retryTimer=null,retryDelay=1500;
            const callback = snapshot => {
                if (generation !== sourceGeneration)return;
                retryDelay=1500;state.sourceFailed=false;receive(snapshot);
            };
            const failed = error => {
                if (generation !== sourceGeneration) return;
                state.sourceFailed=true;
                if (reject) {
                    reject(error);
                }else{
                    state.syncMessage = '전자칠판 자료를 읽지 못했습니다. 연결을 자동 복구하고 있습니다…';
                    console.error('전자칠판 연결 실패:', error);
                    render();
                }
                clearTimeout(retryTimer);
                retryTimer=setTimeout(async()=>{
                    if(stopped||generation!==sourceGeneration)return;
                    try{await auth?.currentUser?.getIdToken(true);}catch(tokenError){}
                    ref.off('value',callback);
                    ref.on('value',callback,failed);
                    retryDelay=Math.min(retryDelay*2,30000);
                },retryDelay);
            };
            ref.on('value', callback, failed);
            sourceStops.push(()=>{stopped=true;clearTimeout(retryTimer);ref.off('value',callback);});
        };
        let sharedReady = false;
        const editorLoaded = new Set();
        let editorStarted = false;

        const startEditorSources = () => {
            if (!user || editorStarted) return;
            editorStarted = true;
            // 교사는 수정 가능한 작은 경로만 직접 구독한다. 좌석·학생·출결·청소는
            // 이미 축약된 blackboardDisplay 값을 사용해 중복 다운로드를 막는다.
            const waiting = new Set(editorSourceKeys);
            Object.entries(sourcePaths).filter(([key]) => editorSourceKeys.has(key))
                .forEach(([key, path]) => subscribe(path, snapshot => {
                    state[key] = key === 'checkinPassword'
                        ? window.CheckinPasswordCore.forDisplay(snapshot.val())
                        : snapshot.val() ?? (key === 'legacyNotice' ? '' : {});
                    editorLoaded.add(key);
                    waiting.delete(key);
                    if (!sharedReady && waiting.size === 0) {
                        state.dataReady = true;
                        state.syncMessage = '';
                    }
                    render();
                }, error => {
                    waiting.delete(key);
                    console.warn(`전자칠판 편집 자료 연결 실패 (${path}):`, error);
                    if (!sharedReady && waiting.size === 0) {
                        state.dataReady = true;
                        state.syncMessage = '';
                        render();
                    }
                }));
        };

        // 공용 요약본 하나로 화면을 먼저 완성한다. 교사 로그인 여부와 관계없이
        // 큰 users/checkins 원본을 기다리지 않으므로 첫 화면이 빠르게 열린다.
        subscribe('blackboardDisplay', snapshot => {
            const shared = snapshot.val();
            if (shared?.schemaVersion !== 1 || !shared.data) {
                if (!state.dataReady) {
                    state.syncMessage = user
                        ? '전자칠판 편집 자료를 불러오고 있습니다…'
                        : '공유 자료가 아직 없습니다. 관리자 PC에서 새 버전의 학급 앱에 한 번 로그인해 주세요.';
                }
            } else {
                Object.keys(sourcePaths).forEach(key => {
                    if (user && editorLoaded.has(key)) return;
                    state[key] = key === 'checkinPassword'
                        ? shared.checkinPassword || null
                        : shared.data[key] ?? (key === 'legacyNotice' ? '' : {});
                });
                sharedReady = true;
                state.dataReady = true;
                state.syncMessage = '';
            }
            render();
            // 첫 화면용 요약본의 응답을 받은 뒤 편집 구독을 시작해 초기 요청이
            // 대용량 데이터 요청과 경쟁하지 않도록 한다.
            startEditorSources();
        });
        render();
    }

    document.getElementById('timeline').addEventListener('click', event => {
        const button = event.target.closest('[data-period-name]');
        if (!button) return;
        const now = koreanNow();
        state.manualModeKey = modeKey(now, getMode(now.hour * 60 + now.minute, getSchedule(now)));
        state.manualPeriodName = button.dataset.periodName;
        render();
    });
    document.getElementById('viewer-controls').addEventListener('click', event => {
        if (!event.target.closest('#bb-return-auto')) return;
        state.manualPeriodName = '';
        state.manualModeKey = '';
        render();
    });
    document.getElementById('stage').addEventListener('click', event => {
        const button = event.target.closest('[data-memo-font-step]');
        if (!button) return;
        const next = readMemoFontLevel() + Number(button.dataset.memoFontStep);
        if (next < 0 || next >= MEMO_FONT_LEVELS.length) return;
        try { localStorage.setItem(MEMO_FONT_KEY, String(next)); } catch (error) { /* 저장 실패해도 화면엔 바로 반영한다 */ }
        applyMemoFontLevel(next);
        render();
    });
    document.getElementById('stage').addEventListener('input', event => {
        const breakMemo = event.target.closest('[data-break-memo]');
        if (breakMemo) { saveBreakMemo(breakMemo.value); return; }
        const dismissal=event.target.closest('[data-dismissal-note]');
        if(dismissal){const status=dismissal.closest('.dismissal-card')?.querySelector('[data-dismissal-status]');if(status)status.textContent='저장 대기 중...';clearTimeout(state.memoTimers.dismissal);state.memoTimers.dismissal=setTimeout(()=>saveDismissalNote(dismissal),800);return;}
        const textarea = event.target.closest('[data-inline-learning-note]');
        if (!textarea) return;
        resizeInlineMemo(textarea);
        const key = textarea.dataset.inlineLearningNote;
        const status = textarea.closest('.inline-memo-card')?.querySelector('[data-memo-status]');
        if (status) status.textContent = '저장 대기 중...';
        clearTimeout(state.memoTimers[key]);
        state.memoTimers[key] = setTimeout(() => saveInlineMemo(textarea), 800);
    });
    document.getElementById('stage').addEventListener('focusout', event => {
        const dismissal=event.target.closest('[data-dismissal-note]');
        if(dismissal){clearTimeout(state.memoTimers.dismissal);saveDismissalNote(dismissal);return;}
        const textarea = event.target.closest('[data-inline-learning-note]');
        if (!textarea) return;
        const key = textarea.dataset.inlineLearningNote;
        clearTimeout(state.memoTimers[key]);
        saveInlineMemo(textarea);
    });

    db.ref('.info/serverTimeOffset').on('value', snapshot => {
        state.serverOffset = Number(snapshot.val()) || 0;
        render();
    });
    if (typeof auth !== 'undefined' && auth?.onAuthStateChanged) {
        auth.onAuthStateChanged(user => {
            state.authUser = user || null;
            updateEditPermission();
            connectSources(state.canEdit ? user : null);
        });
    } else connectSources(null);
    // 백그라운드 탭에서도 시계·교시 전환이 멈추지 않도록 Worker로 1초 틱을 받는다.
    // Worker는 브라우저의 백그라운드 타이머 억제 대상이 아니다. Worker 생성/로드가
    // 막히는 환경(오래된 브라우저, 학교 보안 프로그램의 CSP 등)에서는 기존처럼
    // 메인 스레드 setInterval로 대체한다 — 그 경우에만 백그라운드에서 느려진다.
    let clockFallbackStarted = false;
    function startClockFallback() {
        if (clockFallbackStarted) return;
        clockFallbackStarted = true;
        setInterval(render, 1000);
    }
    try {
        const clockWorker = new Worker('js/blackboard-clock-worker.js');
        clockWorker.onmessage = render;
        clockWorker.onerror = () => {
            console.warn('전자칠판 시계 Worker 오류, 기본 타이머로 대체합니다.');
            startClockFallback();
        };
    } catch (error) {
        console.warn('전자칠판 시계 Worker를 시작하지 못해 기본 타이머로 대체합니다:', error);
        startClockFallback();
    }
    document.addEventListener('visibilitychange', async() => {
        if (document.visibilityState === 'visible') {
            if(state.sourceFailed){
                try{await auth?.currentUser?.getIdToken(true);}catch(error){}
                connectSources(state.canEdit?auth.currentUser:null);
            }
            render();
        }
    });
    window.addEventListener('focus', render);
    window.addEventListener('pageshow', render);
    applyMemoFontLevel(readMemoFontLevel());
    render();
})();
