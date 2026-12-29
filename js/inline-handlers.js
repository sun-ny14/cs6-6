// js/inline-handlers.js
// index.html의 onclick="..." 인라인 핸들러를 이 파일로 옮겼습니다.
// 인라인 스크립트/이벤트 속성은 브라우저나 학교 보안 프로그램이 붙이는
// Content-Security-Policy(nonce 기반)에 의해 막힐 수 있어서, 외부 스크립트
// 파일에서 addEventListener로 붙이는 방식으로 바꿔야 CSP와 무관하게 동작합니다.
// 이 파일은 다른 모든 스크립트가 로드된 뒤 마지막에 실행됩니다.

function bindClick(id,handler){
    const el=document.getElementById(id);
    if(el)el.addEventListener('click',handler);
}

function bindChange(id,handler){
    const el=document.getElementById(id);
    if(el)el.addEventListener('change',handler);
}

function openBlackboardWindow(){
    // 전자칠판은 교사만 연다. 학생 화면에서는 버튼도 숨기지만 여기서도 한 번 더 막는다.
    if(window.isAdmin!==true)return;
    // fullscreen=yes는 표준 window.open 옵션이 아니다(옛 IE 전용). 최신 브라우저는
    // 그냥 무시하지만, 학교 보안 프로그램/팝업 차단 확장 중 일부는 비표준 옵션이
    // 섞인 호출을 수상한 팝업으로 보고 가끔 막는다 — 기기마다 "가끔 안 열린다"던
    // 증상과 맞아떨어져서 뺐다.
    window.open('blackboard.html','_blank');
}

function toggleSidebar(){
    const sidebar=document.getElementById('sidebar-menu');
    const toggleBtn=document.getElementById('sidebar-toggle-btn');

    if(sidebar&&toggleBtn){
        sidebar.classList.toggle('collapsed');
        toggleBtn.classList.toggle('collapsed');

        toggleBtn.innerText=
            sidebar.classList.contains('collapsed')?'▶':'◀';
    }
}

bindClick('pop-close-btn',()=>closePopup());
bindClick('point-popup-close-btn',()=>closePointPopup());
bindClick('point-apply-btn',()=>submitPointPopupCustom());

bindClick('login-btn',()=>handleLogin());

bindClick('sidebar-toggle-btn',()=>toggleSidebar());

bindClick('btn-main',()=>showTab('main'));
bindClick('btn-shop',()=>{showTab('shop');renderShop();});
bindClick('btn-student-checkin',()=>showTab('student-checkin'));
bindClick('btn-assignments',()=>{showTab('assignments');initAssignmentsTab();});
bindClick('btn-points',()=>showTab('points'));
bindClick('btn-housing',()=>showTab('housing'));
bindClick('btn-games',()=>showTab('games'));
bindClick('btn-attendance-admin',()=>showTab('attendance-admin'));
bindClick('btn-blackboard-admin',()=>{showTab('blackboard-admin');initBlackboardAdmin();});
bindClick('btn-class-ops',()=>openClassOpsEntry());
bindClick('btn-cleaning',()=>{showTab('cleaning');renderRoleCleaning();});
bindClick('btn-admin',()=>{showTab('admin');initSettings();});

bindClick('home-board-open-btn',openBlackboardWindow);
bindClick('global-blackboard-fab',openBlackboardWindow);
bindClick('home-notice-board-link',openBlackboardWindow);
bindClick('home-task-tab-link',()=>{showTab('assignments');initAssignmentsTab();});
bindClick('home-shop-tab-link',()=>{showTab('shop');renderShop();});
bindClick('home-clean-tab-link',()=>{showTab('cleaning');renderRoleCleaning();});
bindClick('home-duty-tab-link',()=>{showTab('cleaning');renderRoleCleaning();});

bindClick('checkin-btn',()=>submitCheckIn());

bindChange('checkin-date-filter',()=>refreshCheckinManagement());
bindClick('checkin-refresh-btn',()=>refreshCheckinManagement());
bindClick('checkin-today-btn',()=>{
    const dateInput=document.getElementById('checkin-date-filter');
    if(dateInput)dateInput.value=checkinGetToday();
    refreshCheckinManagement();
});
bindClick('checkin-exclusion-btn',()=>openExclusionPopup());
bindClick('checkin-monthly-calendar-btn',()=>openMonthlyCalendar());

bindClick('btn-add-point-guide',()=>openPointGuideModal());

bindClick('bb-admin-open-btn',openBlackboardWindow);

bindClick('class-ops-change-password-btn',()=>{
    window.classOpsChangePassword&&window.classOpsChangePassword();
});
bindClick('class-ops-lock-btn',()=>{
    window.lockClassJournal&&window.lockClassJournal();
});
bindClick('class-ops-sub-journal',()=>window.switchClassOpsSub('journal'));
bindClick('class-ops-sub-memo',()=>window.switchClassOpsSub('memo'));
bindClick('class-ops-sub-grades',()=>window.switchClassOpsSub('grades'));
bindClick('class-ops-sub-budget',()=>window.switchClassOpsSub('budget'));

bindClick('housing-toggle-btn',()=>toggleHousing());
bindClick('housing-purchase-history-button',()=>openHousingPurchaseHistory());
bindClick('housing-shop-button',()=>openHousingShopPopup());
bindClick('housing-guestbook-button',()=>toggleRoomGuestbook());

bindClick('seat-builder-toggle-btn',()=>toggleSeatBuilder());
bindClick('seat-generate-inputs-btn',()=>generateSeatInputs());
bindClick('seat-save-settings-btn',()=>saveSeatSettings());

bindClick('checkin-password-random-btn',()=>generateRandomPassword());

bindClick('settings-save-btn',()=>saveSettings());
bindClick('gifts-save-btn',()=>saveGifts());
bindClick('bulk-reg-btn',()=>bulkReg());
