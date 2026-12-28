// 닫힌 계정의 자료를 지웠다는 알림이다. 채팅이 켜져 있으면 같은 트랜잭션에서 보낸 메시지의 내용을 지운다.
package kr.timebar.diary.operations;

public record AccountPurged(String userId) { }
