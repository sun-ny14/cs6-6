// js/class-games.js
// "학급 놀이" 탭: 윷놀이(yut/index.html)를 탭 안에서 연다.
// 교사는 여기서 방을 만들고, 학생은 QR코드로 yut/ 페이지를 바로 열어 로그인 없이 참가한다.
// 교사 여부는 yut 페이지가 이 창의 window.isAdmin으로 확인하고, 실제 권한은 database.rules.json이 막는다.
(function () {
    'use strict';

    let loadedFor = null;

    // 탭에 처음 들어올 때만 불러온다. 다른 탭에 다녀와도 놀이는 그대로 이어지고,
    // 로그인한 사람이 바뀌었을 때만 새로 연다.
    window.initClassGamesTab = function () {
        const frame = document.getElementById('class-games-frame');
        if (!frame) return;
        const who = (window.isAdmin === true ? 'teacher:' : 'student:') + String(window.myName || '');
        if (loadedFor === who) return;
        loadedFor = who;
        frame.src = 'yut/index.html?v=20261228-yut-1';
    };
})();
