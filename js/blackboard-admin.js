// js/blackboard-admin.js
(function () {
    'use strict';

    const PERIODS = ['아침','1교시','2교시','3교시','4교시','점심시간','청소시간','5교시','6교시','하교'];
    const WEEKDAYS = [
        {key:'1',label:'월'},{key:'2',label:'화'},{key:'3',label:'수'},
        {key:'4',label:'목'},{key:'5',label:'금'}
    ];
    // subject는 비워 두면 화면 쪽에서 알아서 교시 이름(name)으로 대체해 보여준다.
    // 여기서 이름을 그대로 넣어 두면 관리 화면 과목란에 "2교시"처럼 그대로 떠서 헷갈린다.
    const DEFAULTS = {
        '아침':{startTime:'08:00',endTime:'09:00',subject:''},
        '1교시':{startTime:'09:00',endTime:'09:40',subject:''},
        '2교시':{startTime:'09:50',endTime:'10:30',subject:''},
        '3교시':{startTime:'10:40',endTime:'11:20',subject:''},
        '4교시':{startTime:'11:30',endTime:'12:10',subject:''},
        '점심시간':{startTime:'12:10',endTime:'13:00',subject:''},
        '청소시간':{startTime:'13:00',endTime:'13:20',subject:''},
        '5교시':{startTime:'13:20',endTime:'14:00',subject:''},
        '6교시':{startTime:'14:10',endTime:'14:50',subject:''},
        '하교':{startTime:'14:50',endTime:'18:00',subject:''}
    };
    const state = {
        legacySchedule:{}, periodTimes:{}, baseSchedule:{}, notices:{}, week:{},
        noticeDrafts:{}, selectedNoticeDate:'', selectedWeekStart:'', selectedWeekDate:'', selectedBaseDay:'1'
    };

    function esc(value) {
        return String(value == null ? '' : value).replace(/&/g,'&amp;')
            .replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }
    function todayKst() {
        return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    }
    function addDays(dateString, amount) {
        const date = new Date(`${dateString}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + amount);
        return date.toISOString().slice(0,10);
    }
    function mondayOf(dateString) {
        const day = new Date(`${dateString}T00:00:00Z`).getUTCDay();
        return addDays(dateString, day === 0 ? -6 : 1 - day);
    }
    function dayKey(dateString) {
        return String(new Date(`${dateString}T00:00:00Z`).getUTCDay());
    }
    function isClassPeriod(name) { return /^\d교시$/.test(name); }
    function timeFor(name) {
        return {
            startTime:state.periodTimes[name]?.startTime || DEFAULTS[name].startTime,
            endTime:state.periodTimes[name]?.endTime || DEFAULTS[name].endTime
        };
    }
    function baseForDay(key) {
        const result = {};
        PERIODS.forEach(name => {
            result[name] = {
                ...DEFAULTS[name], ...(state.legacySchedule[name] || {}),
                ...(state.baseSchedule[key]?.[name] || {}), ...timeFor(name)
            };
        });
        return result;
    }

    function ensureStyles() {
        if (document.getElementById('bb-admin-v2-style')) return;
        const style = document.createElement('style');
        style.id = 'bb-admin-v2-style';
        style.textContent = `
            .bb-admin-grid{display:grid;gap:20px}@media(min-width:860px){.bb-admin-grid{grid-template-columns:minmax(0,1.55fr) minmax(0,1.15fr);align-items:start}.bb-admin-grid>.bb-panel:not(.bb-panel--notice){order:-1}.bb-admin-grid>.bb-panel--notice{order:0}}.bb-panel{padding:22px;border:1px solid var(--ui-line);border-radius:16px;background:var(--ui-surface);font-family:var(--ui-font-display)}.bb-panel h3{margin:0 0 10px;color:var(--ui-text)}.bb-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.bb-toolbar h3{margin:0}.bb-toolbar--between{justify-content:space-between}.bb-toolbar--gap{margin-top:8px}.bb-toolbar--gap-sm{margin-top:12px}.bb-panel--notice{background:var(--ui-gold-soft);border-color:var(--ui-gold-line)}.bb-btn{padding:11px 16px;border:0;border-radius:9px;font-weight:900;cursor:pointer}.bb-btn.primary{background:var(--ui-accent);color:var(--ui-on-accent)}.bb-btn.green{background:var(--ui-good-soft);color:var(--ui-good);box-shadow:inset 0 0 0 1px var(--ui-good-line)}.bb-btn.dark{background:var(--ui-surface);color:var(--ui-accent-deep);box-shadow:inset 0 0 0 1px var(--ui-line-strong)}.bb-btn.light{background:var(--ui-surface-soft);color:var(--ui-accent-deep)}.bb-btn.red{background:transparent;color:var(--ui-bad);box-shadow:inset 0 0 0 1px var(--ui-bad-line)}.bb-btn.red:hover{background:var(--ui-bad-soft)}.bb-toolbar--compact .bb-btn{padding:7px 11px;font-size:12px}.bb-toolbar--compact input[type=date]{font-size:12px;padding:7px 9px;min-height:0}.bb-date-strip{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.bb-day-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:8px 0}.bb-day-btn{font-size:13.5px!important;padding:9px 4px!important;text-align:center;white-space:nowrap}.bb-date-btn,.bb-day-btn{position:relative;padding:6px 9px;border:2px solid var(--ui-line);border-radius:9px;background:var(--ui-surface);font-weight:850;font-size:12px;cursor:pointer}.bb-date-btn.active,.bb-day-btn.active{border-color:var(--ui-accent);background:var(--ui-accent-soft);color:var(--ui-accent-deep)}.bb-day-btn.is-today::after{content:"";position:absolute;top:5px;right:5px;width:7px;height:7px;border-radius:50%;background:var(--ui-gold)}.bb-editor{display:grid;gap:6px;margin-top:10px}.bb-period-row{display:flex;align-items:flex-start;gap:8px;padding:7px 10px;border:1px solid var(--ui-line);border-radius:12px;background:var(--ui-surface-soft)}.bb-period-row strong{flex:none;width:58px;padding-top:9px;font-size:14px}.bb-period-row .bb-subject{flex:none;width:96px}.bb-period-row .bb-action{flex:1;min-width:0;min-height:40px;resize:vertical;field-sizing:content}.bb-rm-btn{flex:none;padding:6px 10px;border:1.5px solid var(--ui-line);border-radius:999px;background:var(--ui-surface);color:var(--ui-muted);font:inherit;font-size:12px;font-weight:800;white-space:nowrap;cursor:pointer}.bb-rm-btn:hover{border-color:var(--ui-bad);color:var(--ui-bad)}.bb-rm-note,.bb-rm-back{display:none}.bb-period-row.is-removed{align-items:center;border-style:dashed;background:repeating-linear-gradient(135deg,var(--ui-surface-soft),var(--ui-surface-soft) 8px,var(--ui-surface) 8px,var(--ui-surface) 16px)}.bb-period-row.is-removed>*:not(strong):not(.bb-rm-note):not(.bb-rm-back){display:none}.bb-period-row.is-removed strong{padding-top:0;color:var(--ui-muted);text-decoration:line-through}.bb-period-row.is-removed .bb-rm-note{display:block;flex:1;color:var(--ui-muted);font-size:13.5px;font-weight:700}.bb-period-row.is-removed .bb-rm-back{display:inline-block;flex:none;padding:6px 12px;border:1.5px solid var(--ui-accent);border-radius:999px;background:var(--ui-accent-soft);color:var(--ui-accent-deep);font:inherit;font-size:12px;font-weight:800;cursor:pointer}.bb-dismiss{flex:none;display:flex;flex-direction:column;gap:2px;padding-top:0}.bb-dismiss span{font-size:11px;font-weight:800;color:var(--ui-muted)}.bb-dismiss input{padding:6px 8px;border:1px solid var(--ui-line-strong);border-radius:8px;font:inherit;font-size:13px}.bb-short-bar{margin-top:12px;padding:12px;border:1.5px solid var(--ui-accent);border-radius:12px;background:var(--ui-accent-soft)}.bb-short-bar b{display:block;color:var(--ui-accent-deep)}.bb-short-bar .bb-status{margin:4px 0 8px;font-size:12.5px}.bb-short-row{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.bb-short-row button{padding:7px 12px;border:1.5px solid var(--ui-line);border-radius:9px;background:var(--ui-surface);color:var(--ui-text);font:inherit;font-size:13px;font-weight:800;cursor:pointer}.bb-short-row button:hover{border-color:var(--ui-accent)}.bb-short-row.is-scope button{border-radius:999px;color:var(--ui-muted)}.bb-short-row.is-scope button.on{background:var(--ui-accent);border-color:var(--ui-accent);color:var(--ui-on-accent)}.bb-move{flex:none;position:relative;cursor:pointer;padding-top:4px}.bb-move input{position:absolute;opacity:0;width:0;height:0}.bb-move span{display:inline-block;padding:6px 10px;border:1.5px solid var(--ui-line);border-radius:999px;background:var(--ui-surface);color:var(--ui-muted);font-size:12px;font-weight:800;white-space:nowrap}.bb-move input:checked+span{border-color:var(--ui-accent);background:var(--ui-accent);color:var(--ui-on-accent)}.bb-move input:focus-visible+span{outline:2px solid var(--ui-accent);outline-offset:2px}@media(max-width:520px){.bb-period-row{flex-wrap:wrap}.bb-period-row .bb-action{flex-basis:100%}}.bb-savebar{position:sticky;bottom:0;z-index:2;display:flex;align-items:center;gap:10px;margin-top:10px;padding:10px;border:1px solid var(--ui-line);border-radius:12px;background:var(--ui-surface);box-shadow:0 -4px 14px rgba(15,23,42,.08)}.bb-savebar .bb-dirty{flex:none;color:var(--ui-warn);font-size:12.5px;font-weight:800;white-space:nowrap}.bb-period-row input[type=text],.bb-period-row textarea{padding:8px 10px;border:1px solid var(--ui-line-strong);border-radius:8px;font:inherit;box-sizing:border-box}.bb-panel input[type=date],.bb-panel>textarea{padding:10px;border:1px solid var(--ui-line-strong);border-radius:8px;font:inherit;box-sizing:border-box}#bb-week-anchor{width:auto;max-width:160px}.bb-check{display:flex;align-items:center;gap:6px;font-weight:850;white-space:nowrap}.bb-modal{position:fixed;inset:0;z-index:1000000;display:grid;place-items:center;padding:18px;background:rgba(15,23,42,.62)}.bb-modal[hidden]{display:none}.bb-modal-dialog{width:min(1100px,96vw);max-height:94vh;overflow:auto;padding:25px;border-radius:20px;background:var(--ui-surface);box-shadow:var(--ui-shadow)}.bb-modal-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.bb-modal-head h2{margin:0}.bb-time-grid{display:grid;grid-template-columns:repeat(2,minmax(320px,1fr));gap:12px;margin:18px 0 24px}.bb-time-row{padding:14px;border-radius:10px;background:var(--ui-surface-soft)}.bb-time-row strong{display:block;margin-bottom:8px}.bb-time-row div{display:grid;grid-template-columns:minmax(145px,1fr) auto minmax(145px,1fr);align-items:center;gap:8px}.bb-time-row input[type=time]{width:100%;min-width:0;padding:10px 12px;box-sizing:border-box;font:inherit}.bb-notebook-grid{display:grid;grid-template-columns:repeat(5,minmax(180px,1fr));gap:12px;margin-top:20px}.bb-notebook-day{padding:14px;border-radius:14px;background:var(--ui-surface-soft);border:1px solid var(--ui-line)}.bb-notebook-day h3{margin:0 0 12px;color:var(--ui-text)}.bb-notebook-item{padding:12px;margin-top:9px;border-radius:10px;background:var(--ui-surface);border-left:5px solid var(--ui-accent)}.bb-notebook-item strong,.bb-notebook-item span{display:block}.bb-notebook-item p{margin:7px 0 0;white-space:pre-wrap;line-height:1.45}.bb-status{color:var(--ui-muted);font-weight:800}.bb-empty{padding:28px;border:1px dashed var(--ui-line-strong);border-radius:12px;text-align:center;color:var(--ui-muted);font-weight:800}.bb-empty--error{color:var(--ui-bad)}
            .bb-assignment-form{display:grid;grid-template-columns:1.2fr 1fr auto auto;gap:10px;align-items:center}.bb-assignment-form input{padding:11px;border:1px solid var(--ui-line-strong);border-radius:8px}.bb-assignment-form textarea{grid-column:1/-1}.bb-required-check{display:flex;gap:7px;align-items:center;padding:10px;border-radius:8px;background:var(--ui-warn-soft);color:var(--ui-bad);font-weight:900;white-space:nowrap}.bb-assignment-list{display:grid;gap:10px;margin-top:16px}.bb-assignment-row{display:grid;grid-template-columns:1fr auto;gap:12px;padding:15px;border:1px solid var(--ui-line);border-radius:12px;background:var(--ui-surface-soft)}.bb-assignment-row strong,.bb-assignment-row span{display:block}.bb-assignment-row p{margin:8px 0 0;white-space:pre-wrap}.bb-student-checks{display:flex;gap:7px;flex-wrap:wrap;margin-top:12px}.bb-student-check{min-width:58px;padding:9px;border:2px solid var(--ui-gold-line);border-radius:9px;background:var(--ui-gold-soft);color:var(--ui-gold);font-weight:900;cursor:pointer}.bb-student-check.is-done{border-color:var(--ui-good);background:var(--ui-good);color:var(--ui-on-accent);text-decoration:line-through}
            #bb-save-week,#bb-save-settings{width:100%;padding:16px}#bb-save-week{flex:1;width:auto;margin:0;padding:12px}#bb-save-settings{margin-top:18px}#bb-settings-content>h3:first-of-type{margin-top:24px}

            #bb-schedule-form-container .bb-notice-calendar{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:16px 0}.bb-calendar-toolbar{margin-top:16px}.bb-calendar-toolbar strong{min-width:140px;text-align:center;font-size:23px}.bb-calendar-weekday{text-align:center;padding:8px 0;font-size:16px;font-weight:900;color:var(--ui-muted)}
            #bb-schedule-form-container .bb-calendar-day{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:8px;width:100%;min-width:0;min-height:100px;margin:0;padding:10px;border:1px solid var(--ui-line);border-radius:10px;background:var(--ui-surface);text-align:left;color:var(--ui-text);font-size:16px;cursor:pointer;overflow:hidden;box-sizing:border-box}
            #bb-schedule-form-container .bb-calendar-day.active{border:2px solid var(--ui-accent);background:var(--ui-accent-soft);padding:9px}.bb-calendar-day.is-today .bb-calendar-day-head b{color:var(--ui-accent-deep);text-decoration:underline;text-underline-offset:4px}.bb-calendar-day.has-notice{box-shadow:inset 0 -4px var(--ui-gold-line)}.bb-calendar-day-head{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap}.bb-calendar-day-head small{font-size:11px;color:var(--ui-gold)}.bb-calendar-preview{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;white-space:pre-wrap;font-size:14px;line-height:1.4}.bb-notice-editor-label{display:block;margin:18px 0 8px;font-size:19px;font-weight:900;color:var(--ui-text)}
            .bb-notice-check-list{display:grid;gap:8px;margin-top:10px}.bb-notice-check-list .bb-check{padding:10px 12px;border:1px solid var(--ui-line);border-radius:9px;background:var(--ui-surface)}.bb-notice-check-list .bb-check span{padding:4px 7px;border-radius:999px;background:var(--ui-accent-soft);color:var(--ui-accent-deep);font-size:12px}.bb-notice-check-list .bb-check strong{white-space:normal}
            @media(max-width:600px){#bb-schedule-form-container .bb-calendar-day{min-height:78px;padding:5px;font-size:14px}#bb-schedule-form-container .bb-calendar-day.active{padding:4px}.bb-calendar-preview{font-size:11px}.bb-calendar-day-head small{font-size:9px}.bb-calendar-toolbar strong{min-width:90px;font-size:19px}}
            @media(max-width:1000px){.bb-notebook-grid{grid-template-columns:repeat(2,1fr)}}@media(max-width:760px){.bb-time-grid,.bb-notebook-grid{grid-template-columns:1fr}}
        `;
        document.head.appendChild(style);
    }

    // 교시 하나를 한 줄로: 교시 이름 · 과목 · 이동수업 · 화면 안내 문구.
    // 아침·점심·청소·하교는 과목이 없으므로 과목칸을 두지 않는다.
    // 교시 하나를 한 줄로: 교시 이름 · 과목 · 이동수업 · 화면 안내 문구.
    // 수업이 없는 교시는 "수업 없음"으로 빼 두면 전자칠판에서 건너뛴다(입력한 내용은 그대로 보관).
    // 하교 줄에는 하교 시작 시각을 직접 넣는 칸이 있다(비우면 기본 하교 시간).
    function periodEditorHtml(schedule) {
        return PERIODS.map(name => {
            const item = schedule[name] || DEFAULTS[name];
            const isClass = isClassPeriod(name);
            const subject = item.subject && item.subject !== name ? item.subject : '';
            const removed = isClass && item.removed === true;
            return `<section class="bb-period-row${removed ? ' is-removed' : ''}" data-period="${name}">
                <strong>${name}</strong>
                ${isClass ? `<input type="text" class="bb-subject" data-period="${name}" value="${esc(subject)}" placeholder="과목명">` : ''}
                ${isClass ? `<label class="bb-move" title="이동수업이면 눌러서 켜세요"><input type="checkbox" class="bb-moving" data-period="${name}" ${item.isMovingClass?'checked':''}><span>🚶 이동</span></label>` : ''}
                ${name === '하교' ? `<label class="bb-dismiss" title="비워 두면 기본 하교 시간(${esc(timeFor('하교').startTime)})입니다"><span>하교 시작</span><input type="time" class="bb-dismiss-start" value="${esc(item.dismissalStart || '')}"></label>` : ''}
                <textarea class="bb-action" data-period="${name}" rows="1" placeholder="화면 안내 문구${isClass?' (선택)':''}">${esc(item.action || '')}</textarea>
                ${isClass ? `<button type="button" class="bb-rm-btn" data-rm-toggle="${name}">🚫 수업 없음</button><span class="bb-rm-note">수업 없음 — 전자칠판에서 건너뜁니다</span><button type="button" class="bb-rm-back" data-rm-toggle="${name}">↩ 다시 넣기</button>` : ''}
            </section>`;
        }).join('');
    }
    function readEditor(container, fallback) {
        const result = {};
        PERIODS.forEach(name => {
            const find = selector => container.querySelector(`${selector}[data-period="${name}"]`);
            const old = fallback[name] || DEFAULTS[name];
            result[name] = {
                subject:String(find('.bb-subject')?.value || '').trim(),
                action:String(find('.bb-action')?.value || '').trim(),
                isMovingClass:Boolean(find('.bb-moving')?.checked),
                showLearningNote:Boolean(old.showLearningNote),
                learningNote:String(old.learningNote || '').trim()
            };
            if (isClassPeriod(name)) {
                result[name].removed = Boolean(container.querySelector(`.bb-period-row[data-period="${name}"]`)?.classList.contains('is-removed'));
            } else if (name === '하교') {
                result[name].dismissalStart = String(container.querySelector('.bb-dismiss-start')?.value || '');
            }
        });
        return result;
    }

    // 수업을 뺀 뒤 남은 일정 중 마지막 일정이 끝나는 시각 = 자동으로 채울 하교 시작 시각.
    function autoDismissalStart(removedNames) {
        const left = PERIODS.filter(name => name !== '하교' && !removedNames.includes(name));
        return left.length ? timeFor(left[left.length - 1]).endTime : '';
    }
    // 편집 중인 줄들에서 수업 없음을 켜고 끈 뒤, 하교 시작 칸을 그에 맞게 채운다(직접 고칠 수 있다).
    function toggleRemoved(editor, name) {
        const row = editor.querySelector(`.bb-period-row[data-period="${name}"]`);
        if (!row) return;
        row.classList.toggle('is-removed');
        const removedNames = Array.from(editor.querySelectorAll('.bb-period-row.is-removed')).map(el => el.dataset.period);
        const start = editor.querySelector('.bb-dismiss-start');
        if (start) start.value = removedNames.length ? autoDismissalStart(removedNames) : '';
    }
    // 하루치 시간표 객체에 "빠진 교시 목록"을 그대로 적용한다(목록에 없는 수업 교시는 다시 넣는다).
    function applyRemoved(day, removedNames) {
        PERIODS.filter(isClassPeriod).forEach(name => {
            day[name] = { ...(day[name] || DEFAULTS[name]), removed: removedNames.includes(name) };
        });
        day['하교'] = { ...(day['하교'] || DEFAULTS['하교']), dismissalStart: removedNames.length ? autoDismissalStart(removedNames) : '' };
    }

    function normalizeNotice(value) {
        if (value && typeof value === 'object' && Array.isArray(value.items)) {
            const items=value.items.map((item,index)=>({
                id:String(item?.id||`line_${index}`),
                text:String(item?.text||'').trim(),
                showOnHome:item?.showOnHome===true
            })).filter(item=>item.text);
            return {text:items.map(item=>item.text).join('\n'),items};
        }
        const text=String(value||'').trim();
        return {text,items:text.split(/\r?\n/).map((line,index)=>({
            id:`line_${index}`,text:line.trim(),showOnHome:true
        })).filter(item=>item.text)};
    }
    function captureNoticeDraft() {
        const input = document.getElementById('bb-notice-text');
        if (!input || !state.selectedNoticeDate) return;
        const checks=Array.from(document.querySelectorAll('[data-notice-home-index]'))
            .map(box=>Boolean(box.checked));
        const items=String(input.value||'').split(/\r?\n/).map((line,index)=>({
            id:`line_${index}`,text:line.trim(),showOnHome:checks[index]??true
        })).filter(item=>item.text);
        state.noticeDrafts[state.selectedNoticeDate]={text:input.value,items};
    }
    function noticeFor(date) {
        return Object.hasOwn(state.noticeDrafts, date)
            ? normalizeNotice(state.noticeDrafts[date])
            : normalizeNotice(state.notices[date]);
    }
    function renderNoticeChecks() {
        const target=document.getElementById('bb-notice-home-checks');if(!target)return;
        const notice=noticeFor(state.selectedNoticeDate);
        target.innerHTML=notice.items.length
            ?notice.items.map((item,index)=>`<label class="bb-check"><input type="checkbox" data-notice-home-index="${index}" ${item.showOnHome?'checked':''}> <span>오늘의 알림</span><strong>${index+1}. ${esc(item.text)}</strong></label>`).join('')
            :'<div class="bb-status">공지 내용을 엔터로 나누면 항목별 체크칸이 생깁니다.</div>';
    }
    function selectNoticeDate(date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
        captureNoticeDraft();
        state.selectedNoticeDate = date;
        renderNoticeStrip();
    }
    function moveNoticeMonth(amount) {
        const date = new Date(`${state.selectedNoticeDate}T00:00:00Z`);
        const originalDay = date.getUTCDate();
        date.setUTCDate(1);
        date.setUTCMonth(date.getUTCMonth() + amount);
        const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
        date.setUTCDate(Math.min(originalDay, last));
        selectNoticeDate(date.toISOString().slice(0, 10));
    }
    function renderNoticeStrip() {
        const calendar = document.getElementById('bb-notice-date-strip');
        if (!calendar) return;
        const first = `${state.selectedNoticeDate.slice(0, 7)}-01`;
        const firstDate = new Date(`${first}T00:00:00Z`);
        const days = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 0)).getUTCDate();
        const today = todayKst();
        const weekdayDates = Array.from({length:days}, (_, index) => addDays(first, index))
            .filter(date => {
                const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
                return weekday >= 1 && weekday <= 5;
            });
        const firstWeekday = weekdayDates.length
            ? new Date(`${weekdayDates[0]}T00:00:00Z`).getUTCDay()
            : 1;
        const leading = Math.max(0, firstWeekday - 1);
        const headings = ['월','화','수','목','금'].map(day => `<div class="bb-calendar-weekday">${day}</div>`).join('');
        const leadingBlanks = Array.from({length:leading}, () => '<div class="bb-calendar-blank" aria-hidden="true"></div>').join('');
        calendar.innerHTML = headings + leadingBlanks + weekdayDates.map(date => {
            const day = Number(date.slice(8));
            const notice=noticeFor(date);
            const text=notice.text;
            const draft = Object.hasOwn(state.noticeDrafts, date);
            const selected = date === state.selectedNoticeDate;
            return `<button type="button" class="bb-calendar-day${selected ? ' active' : ''}${date === today ? ' is-today' : ''}${text.trim() ? ' has-notice' : ''}" data-notice-date="${date}" aria-pressed="${selected}" aria-label="${date}${date === today ? ' 오늘' : ''}${text.trim() ? ' 공지 있음' : ' 공지 없음'}" title="${esc(text)}"><span class="bb-calendar-day-head"><b>${day}</b>${date === today ? '<small>오늘</small>' : ''}${draft ? '<small>작성 중</small>' : ''}</span><span class="bb-calendar-preview">${esc(text)}</span></button>`;
        }).join('');
        document.getElementById('bb-notice-month-label').textContent = `${firstDate.getUTCFullYear()}년 ${firstDate.getUTCMonth() + 1}월`;
        document.getElementById('bb-notice-editor-label').textContent = `${state.selectedNoticeDate} 공지`;
        document.getElementById('bb-notice-text').value = noticeFor(state.selectedNoticeDate).text;
        renderNoticeChecks();
    }
    function captureWeekDay() {
        const editor = document.getElementById('bb-week-editor');
        if (!editor?.querySelector('.bb-subject')) return;
        state.week[state.selectedWeekDate] = readEditor(editor,state.week[state.selectedWeekDate] || baseForDay(dayKey(state.selectedWeekDate)));
    }
    function renderWeekTabs() {
        const tabs = document.getElementById('bb-week-day-tabs');
        if (!tabs) return;
        const today=todayKst();
        tabs.innerHTML = WEEKDAYS.map((day,index) => {
            const date = addDays(state.selectedWeekStart,index);
            return `<button type="button" class="bb-day-btn${date===state.selectedWeekDate?' active':''}${date===today?' is-today':''}" data-week-date="${date}">${day.label} · ${Number(date.slice(8))}일${state.week[date]?' ✓':''}</button>`;
        }).join('');
        document.getElementById('bb-week-label').textContent = `${state.selectedWeekStart} ~ ${addDays(state.selectedWeekStart,4)}`;
    }
    function setWeekDirty(dirty) {
        state.weekDirty = dirty;
        const mark = document.getElementById('bb-week-dirty');
        if (mark) mark.hidden = !dirty;
    }
    function renderWeekEditor() {
        const editor = document.getElementById('bb-week-editor');
        if (editor) editor.innerHTML = periodEditorHtml(state.week[state.selectedWeekDate] || baseForDay(dayKey(state.selectedWeekDate)));
    }

    function renderMain() {
        const container = document.getElementById('bb-schedule-form-container');
        container.innerHTML = `<div class="bb-admin-grid">
            <section class="bb-panel bb-panel--notice">
                <h3>📅 공지 달력</h3>
                <div class="bb-toolbar bb-calendar-toolbar"><button type="button" class="bb-btn light" id="bb-notice-prev" aria-label="이전 달">◀ 이전 달</button><strong id="bb-notice-month-label" aria-live="polite"></strong><button type="button" class="bb-btn light" id="bb-notice-next" aria-label="다음 달">다음 달 ▶</button><button type="button" class="bb-btn dark" id="bb-notice-today">오늘</button></div>
                <div class="bb-notice-calendar" id="bb-notice-date-strip" aria-label="월별 공지 달력"></div>
                <label id="bb-notice-editor-label" for="bb-notice-text" class="bb-notice-editor-label"></label>
                <textarea id="bb-notice-text" rows="4" placeholder="선택한 날짜에 표시할 전자칠판 공지"></textarea>
                <div id="bb-notice-home-checks" class="bb-notice-check-list"></div>
                <div class="bb-toolbar bb-toolbar--gap-sm"><button class="bb-btn primary" id="bb-save-notice">공지 저장</button><button class="bb-btn red" id="bb-delete-notice">공지 삭제</button></div>
            </section>
            <section class="bb-panel">
                <div class="bb-toolbar bb-toolbar--between"><h3>🗓️ 주간 시간표</h3><button class="bb-btn dark" id="bb-open-settings">⚙️ 교시 시간·기본 시간표 설정</button></div>
                <div class="bb-toolbar bb-toolbar--gap bb-toolbar--compact"><input type="date" id="bb-week-anchor" value="${state.selectedWeekStart}"><button class="bb-btn light" id="bb-load-week">해당 주 열기</button><button class="bb-btn green" id="bb-copy-base">기본 시간표 불러오기</button><button class="bb-btn dark" id="bb-view-notebook">📖 주간 배움공책 &amp; 메모 모아보기</button><strong id="bb-week-label"></strong></div>
                <div class="bb-day-tabs" id="bb-week-day-tabs"></div><div class="bb-editor" id="bb-week-editor"></div>
                <div class="bb-short-bar" id="bb-short-bar">
                    <b>✂️ 단축수업</b>
                    <p class="bb-status">수업이 없는 교시를 빼면 전자칠판에서 건너뛰고, 하교 시작도 남은 일정이 끝나는 시각으로 맞춰져요(하교 줄에서 직접 고칠 수 있어요). 이 버튼은 빠질 교시를 한 번에 정해요.</p>
                    <div class="bb-short-row">
                        <button type="button" data-short="5교시,6교시">5·6교시 빼기</button>
                        <button type="button" data-short="6교시">6교시만 빼기</button>
                        <button type="button" data-short="">모두 다시 넣기</button>
                    </div>
                    <div class="bb-short-row is-scope" id="bb-short-scope">
                        <button type="button" data-short-scope="day" class="on">이 날만</button>
                        <button type="button" data-short-scope="week">이 주 전체</button>
                        <button type="button" data-short-scope="base">매주 (기본 시간표)</button>
                    </div>
                    <p class="bb-status" style="margin:0">이 날만·이 주 전체는 아래 저장 버튼을 눌러야 반영돼요. 매주는 바로 기본 시간표에 저장돼요(이미 저장한 주는 그대로예요).</p>
                </div>
                <div class="bb-savebar"><span class="bb-dirty" id="bb-week-dirty" hidden>● 저장 안 한 변경이 있어요</span><button class="bb-btn primary" id="bb-save-week">💾 이 주 시간표 저장</button></div>
            </section>
        </div>`;
        renderNoticeStrip(); renderWeekTabs(); renderWeekEditor(); bindMainEvents(container); setWeekDirty(Boolean(state.weekDirty));
    }

    function bindMainEvents(container) {
        // 관리 탭을 다시 열어도 클릭 핸들러가 중복 등록되지 않게 교체합니다.
        container.oninput = event => { if (event.target.closest('#bb-week-editor')) setWeekDirty(true); };
        container.onclick = async event => {
            const rmToggle = event.target.closest('[data-rm-toggle]');
            if (rmToggle) { toggleRemoved(document.getElementById('bb-week-editor'), rmToggle.dataset.rmToggle); setWeekDirty(true); return; }
            const scopeBtn = event.target.closest('[data-short-scope]');
            if (scopeBtn) { state.shortScope = scopeBtn.dataset.shortScope; document.querySelectorAll('[data-short-scope]').forEach(btn => btn.classList.toggle('on', btn === scopeBtn)); return; }
            const shortBtn = event.target.closest('[data-short]');
            if (shortBtn) { await applyShortening(shortBtn.dataset.short ? shortBtn.dataset.short.split(',') : []); return; }
            const noticeDay = event.target.closest('[data-notice-date]');
            if (noticeDay) { selectNoticeDate(noticeDay.dataset.noticeDate); return; }
            if (event.target.closest('#bb-notice-prev')) { moveNoticeMonth(-1); return; }
            if (event.target.closest('#bb-notice-next')) { moveNoticeMonth(1); return; }
            if (event.target.closest('#bb-notice-today')) { selectNoticeDate(todayKst()); return; }
            const weekDay = event.target.closest('[data-week-date]');
            if (weekDay) { captureWeekDay(); state.selectedWeekDate=weekDay.dataset.weekDate; renderWeekTabs(); renderWeekEditor(); return; }
            if (event.target.closest('#bb-open-settings')) openSettings();
            if (event.target.closest('#bb-save-notice')) await saveNotice();
            if (event.target.closest('#bb-delete-notice')) await deleteNotice();
            if (event.target.closest('#bb-load-week')) {
                const anchor=document.getElementById('bb-week-anchor').value || todayKst();
                await loadWeek(mondayOf(anchor));
            }
            if (event.target.closest('#bb-copy-base')) {
                captureWeekDay();
                WEEKDAYS.forEach((day,index)=>{state.week[addDays(state.selectedWeekStart,index)]=baseForDay(day.key);});
                renderWeekTabs(); renderWeekEditor(); setWeekDirty(true);
            }
            if (event.target.closest('#bb-view-notebook')) await openWeeklyNotebook();
            if (event.target.closest('#bb-save-week')) await saveWeek();
        };
        document.getElementById('bb-notice-text').addEventListener('input',()=>{captureNoticeDraft();renderNoticeChecks();});
        document.getElementById('bb-notice-home-checks').addEventListener('change',captureNoticeDraft);
    }
    // 단축수업 버튼: 빠질 교시 목록을 고른 범위(이 날 / 이 주 / 매주 기본 시간표)에 적용한다.
    async function applyShortening(removedNames) {
        const scope = state.shortScope || 'day';
        const label = removedNames.length ? `${removedNames.join('·')}을(를) 뺀` : '모든 수업을 다시 넣은';
        captureWeekDay();
        if (scope === 'base') {
            if (!confirm(`매주 월~금 기본 시간표를 ${label} 상태로 바꾸고 바로 저장합니다.\n이미 저장해 둔 주는 그대로입니다. 계속할까요?`)) return;
            WEEKDAYS.forEach(day => {
                const base = state.baseSchedule[day.key] = state.baseSchedule[day.key] || {};
                applyRemoved(base, removedNames);
            });
            try {
                await db.ref('blackboard/baseSchedule').set(state.baseSchedule);
            } catch (error) {
                console.error('기본 시간표 저장 실패:', error);
                alert('기본 시간표를 저장하지 못했습니다. 로그인 상태를 확인해 주세요.');
                return;
            }
            renderWeekEditor();
            alert('매주 기본 시간표에 반영했습니다.');
            return;
        }
        const dates = scope === 'week' ? WEEKDAYS.map((day, index) => addDays(state.selectedWeekStart, index)) : [state.selectedWeekDate];
        dates.forEach(date => {
            const day = state.week[date] = state.week[date] || baseForDay(dayKey(date));
            applyRemoved(day, removedNames);
        });
        renderWeekEditor(); renderWeekTabs(); setWeekDirty(true);
    }
    async function loadWeek(weekStart) {
        const snapshot=await db.ref(`blackboard/weeklySchedules/${weekStart}`).once('value');
        state.week=snapshot.val()||{}; state.selectedWeekStart=weekStart; state.selectedWeekDate=weekStart;
        renderWeekTabs(); renderWeekEditor(); setWeekDirty(false);
    }
    async function saveNotice() {
        const date = state.selectedNoticeDate;
        captureNoticeDraft();
        const notice=noticeFor(date);
        const text=notice.text.trim();
        const saved=text?{text,items:notice.items}:null;
        const savedFingerprint=JSON.stringify(normalizeNotice(saved));
        try {
            await db.ref(`blackboard/notices/${date}`).set(saved);
            if (saved) state.notices[date] = saved; else delete state.notices[date];
            // 저장 요청 중 다른 날짜로 이동하거나 새로 입력한 내용은 지우지 않습니다.
            captureNoticeDraft();
            if(JSON.stringify(normalizeNotice(state.noticeDrafts[date]))===savedFingerprint){
                delete state.noticeDrafts[date];
            }
            renderNoticeStrip();
            alert(`${date} 공지를 저장했습니다.`);
        } catch (error) {
            console.error('공지 저장 실패:', error);
            alert('공지를 저장하지 못했습니다. 작성한 내용은 유지됩니다. 연결 후 다시 시도해 주세요.');
        }
    }
    async function deleteNotice() {
        const date = state.selectedNoticeDate;
        captureNoticeDraft();
        const deletingFingerprint=JSON.stringify(normalizeNotice(state.noticeDrafts[date]));
        // '공지 저장' 바로 옆 버튼이라 오클릭이 잦습니다. 지운 내용을 들고 되돌리기를 답니다.
        const before = state.notices[date];
        try {
            await db.ref(`blackboard/notices/${date}`).remove();
            delete state.notices[date];
            captureNoticeDraft();
            if(JSON.stringify(normalizeNotice(state.noticeDrafts[date]))===deletingFingerprint){
                delete state.noticeDrafts[date];
            }
            renderNoticeStrip();

            if (typeof window.showUndoBar === 'function' && before != null) {
                window.showUndoBar(`${date} 공지를 삭제했습니다.`, async () => {
                    await db.ref(`blackboard/notices/${date}`).set(before);
                    state.notices[date] = before;
                    renderNoticeStrip();
                }, 12);
            } else {
                alert(`${date} 공지를 삭제했습니다.`);
            }
        } catch (error) {
            console.error('공지 삭제 실패:', error);
            alert('공지를 삭제하지 못했습니다. 연결 후 다시 시도해 주세요.');
        }
    }
    // 배움공책 & 메모는 전자칠판 화면에서 바로 저장되므로, 이 관리 화면이 들고 있는
    // 주간 시간표 사본에는 그 뒤에 적은 내용이 없을 수 있다. 사본을 그대로 덮어쓰면
    // (특히 "기본 시간표 불러오기" 뒤에는) 적어 둔 배움공책이 지워졌다. 저장 직전에
    // 서버의 최신 배움공책을 사본에 옮겨 담아 지워지지 않게 한다.
    function keepLearningNotes(latest) {
        Object.entries(latest || {}).forEach(([date, day]) => {
            if (!day || typeof day !== 'object') return;
            if (!state.week[date]) { state.week[date] = day; return; }
            Object.entries(day).forEach(([period, item]) => {
                if (!item || typeof item !== 'object') return;
                const target = state.week[date][period] = state.week[date][period] || {};
                target.learningNote = String(item.learningNote || '');
                target.showLearningNote = Boolean(item.showLearningNote);
            });
        });
    }
    async function saveWeek() {
        captureWeekDay();
        const weekRef = db.ref(`blackboard/weeklySchedules/${state.selectedWeekStart}`);
        keepLearningNotes((await weekRef.once('value')).val());
        await weekRef.set(state.week);
        setWeekDirty(false);
        renderWeekTabs(); alert(`${state.selectedWeekStart} 주간 시간표를 저장했습니다.`);
    }

    async function openWeeklyNotebook() {
        let modal=document.getElementById('bb-notebook-modal');
        if(!modal){
            modal=document.createElement('div');modal.id='bb-notebook-modal';modal.className='bb-modal';modal.hidden=true;
            modal.innerHTML='<div class="bb-modal-dialog"><div class="bb-modal-head"><h2>📖 주간 배움공책 &amp; 메모</h2><button class="bb-btn light" data-notebook-close>닫기</button></div><p class="bb-status">Firebase에 저장된 내용을 날짜·교시 순서로 표시합니다.</p><div id="bb-notebook-content"></div></div>';
            modal.addEventListener('click',event=>{if(event.target===modal||event.target.closest('[data-notebook-close]')){modal.hidden=true;document.body.style.overflow='';}});
            document.body.appendChild(modal);
        }
        const content=modal.querySelector('#bb-notebook-content');content.innerHTML='<div class="bb-empty">주간 배움공책 &amp; 메모를 불러오는 중입니다.</div>';modal.hidden=false;document.body.style.overflow='hidden';
        try{
            const snapshot=await db.ref(`blackboard/weeklySchedules/${state.selectedWeekStart}`).once('value');
            const savedWeek=snapshot.val()||{};
            let total=0;
            content.innerHTML=`<div class="bb-notebook-grid">${WEEKDAYS.map((day,index)=>{
                const date=addDays(state.selectedWeekStart,index);const schedule=savedWeek[date]||{};
                const notes=PERIODS.filter(isClassPeriod).map(name=>({name,...(schedule[name]||{})})).filter(item=>String(item.learningNote||'').trim());total+=notes.length;
                return `<section class="bb-notebook-day"><h3>${day.label}요일 · ${date.slice(5)}</h3>${notes.length?notes.map(item=>`<article class="bb-notebook-item"><strong>${item.name} · ${esc(item.subject||'')}</strong><p>${esc(item.learningNote)}</p></article>`).join(''):'<div class="bb-status">저장된 내용 없음</div>'}</section>`;
            }).join('')}</div>`;
            if(!total)content.innerHTML='<div class="bb-empty">이 주에 저장된 배움공책 &amp; 메모가 없습니다.</div>';
        }catch(error){console.error('주간 배움공책 & 메모 조회 실패:',error);content.innerHTML='<div class="bb-empty bb-empty--error">주간 배움공책 &amp; 메모를 불러오지 못했습니다.</div>';}
    }

    function ensureModal() {
        let modal=document.getElementById('bb-settings-modal');
        if(modal)return modal;
        modal=document.createElement('div'); modal.id='bb-settings-modal'; modal.className='bb-modal'; modal.hidden=true;
        modal.innerHTML=`<div class="bb-modal-dialog"><div class="bb-modal-head"><h2>⚙️ 전자칠판 기본 설정</h2><button class="bb-btn light" data-bb-close>닫기</button></div><p class="bb-status">교시 시간과 월~금 기본 시간표는 여기에서 한 번 설정해 두면 됩니다.</p><div id="bb-settings-content"></div></div>`;
        modal.addEventListener('click',event=>{if(event.target===modal||event.target.closest('[data-bb-close]'))closeSettings();});
        document.body.appendChild(modal); return modal;
    }
    function captureBaseDay() {
        const editor=document.getElementById('bb-base-editor');
        if(editor?.querySelector('.bb-subject'))state.baseSchedule[state.selectedBaseDay]=readEditor(editor,baseForDay(state.selectedBaseDay));
    }
    function renderBaseEditor() {
        const editor=document.getElementById('bb-base-editor');
        if(editor)editor.innerHTML=periodEditorHtml(baseForDay(state.selectedBaseDay));
        document.querySelectorAll('[data-base-day]').forEach(button=>button.classList.toggle('active',button.dataset.baseDay===state.selectedBaseDay));
    }
    function openSettings() {
        const modal=ensureModal(); const content=modal.querySelector('#bb-settings-content');
        content.innerHTML=`<h3>⏰ 교시 시간 설정</h3><div class="bb-time-grid">${PERIODS.map(name=>{const time=timeFor(name);return `<div class="bb-time-row"><strong>${name}</strong><div><input type="time" class="bb-time-start" data-period="${name}" value="${time.startTime}"><span>~</span><input type="time" class="bb-time-end" data-period="${name}" value="${time.endTime}"></div></div>`;}).join('')}</div>
            <h3>📚 월~금 기본 시간표</h3><p class="bb-status">이동수업은 여기에서 체크하면 매주 그대로 복사됩니다.</p><div class="bb-day-tabs">${WEEKDAYS.map(day=>`<button class="bb-day-btn${day.key===state.selectedBaseDay?' active':''}" data-base-day="${day.key}">${day.label}요일</button>`).join('')}</div><div class="bb-editor" id="bb-base-editor"></div><button class="bb-btn primary" id="bb-save-settings">기본 설정 저장</button>`;
        content.onclick=async event=>{const rm=event.target.closest('[data-rm-toggle]');if(rm){toggleRemoved(document.getElementById('bb-base-editor'),rm.dataset.rmToggle);return;}const day=event.target.closest('[data-base-day]');if(day){captureBaseDay();state.selectedBaseDay=day.dataset.baseDay;renderBaseEditor();}if(event.target.closest('#bb-save-settings'))await saveSettings();};
        renderBaseEditor(); modal.hidden=false; document.body.style.overflow='hidden';
    }
    function closeSettings() { const modal=document.getElementById('bb-settings-modal');if(modal)modal.hidden=true;document.body.style.overflow=''; }
    async function saveSettings() {
        captureBaseDay(); const modal=document.getElementById('bb-settings-modal');
        PERIODS.forEach(name=>{const find=selector=>modal.querySelector(`${selector}[data-period="${name}"]`);state.periodTimes[name]={startTime:String(find('.bb-time-start')?.value||DEFAULTS[name].startTime),endTime:String(find('.bb-time-end')?.value||DEFAULTS[name].endTime)};});
        await db.ref('blackboard').update({periodTimes:state.periodTimes,baseSchedule:state.baseSchedule});
        closeSettings(); renderWeekEditor(); alert('교시 시간과 기본 시간표를 저장했습니다.');
    }

    window.initBlackboardAdmin=async function () {
        const container=document.getElementById('bb-schedule-form-container');if(!container)return;
        captureNoticeDraft();
        ensureStyles();container.innerHTML='<div class="bb-empty">전자칠판 정보를 불러오는 중입니다.</div>';
        const today=todayKst();state.selectedNoticeDate=today;state.selectedWeekStart=mondayOf(today);
        const todayWeekday=new Date(`${today}T00:00:00Z`).getUTCDay();
        // 주말엔 평일 탭이 없으니 월요일로, 평일엔 오늘 요일 탭이 기본으로 열리게 한다.
        state.selectedWeekDate=(todayWeekday>=1&&todayWeekday<=5)?today:state.selectedWeekStart;
        try{
            const [legacySchedule,periodTimes,baseSchedule,notices,week]=await Promise.all([
                db.ref('blackboard/schedule').once('value'),db.ref('blackboard/periodTimes').once('value'),
                db.ref('blackboard/baseSchedule').once('value'),db.ref('blackboard/notices').once('value'),
                db.ref(`blackboard/weeklySchedules/${state.selectedWeekStart}`).once('value')
            ]);
            state.legacySchedule=legacySchedule.val()||{};state.periodTimes=periodTimes.val()||{};state.baseSchedule=baseSchedule.val()||{};state.notices=notices.val()||{};state.week=week.val()||{};
            renderMain();
        }catch(error){console.error('전자칠판 관리 로딩 실패:',error);container.innerHTML='<div class="bb-empty bb-empty--error">전자칠판 정보를 불러오지 못했습니다.</div>';}
    };
    window.saveBlackboardScheduleFromForm=saveWeek;
})();
