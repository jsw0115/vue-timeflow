package kr.timebar.diary.common;

import jakarta.persistence.LockTimeoutException;
import jakarta.persistence.OptimisticLockException;
import jakarta.persistence.PessimisticLockException;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.util.DisconnectedClientHelper;

import java.io.IOException;
import java.util.NoSuchElementException;
import java.util.stream.Collectors;

/**
 * 오류 본문은 요청의 Accept와 상관없이 JSON이다. 형식을 정해 두지 않으면 text/event-stream만 받는 요청(채팅 SSE)에
 * 본문을 쓰지 못하고, 서블릿 오류 경로가 다시 인증에 걸려 429·500이 401로 바뀐다(IMP-042).
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger LOGGER = LoggerFactory.getLogger(ApiExceptionHandler.class);
    /** 끊긴 연결을 DEBUG 한 줄로 남긴다. */
    private static final DisconnectedClientHelper DISCONNECTED = new DisconnectedClientHelper(ApiExceptionHandler.class.getName());

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiResponse<Void>> handleApiException(ApiException e) {
        return ResponseEntity.status(e.errorCode().status()).contentType(MediaType.APPLICATION_JSON).body(new ApiResponse<>(false, null, e.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> handleValidation(MethodArgumentNotValidException e) {
        String message = e.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getDefaultMessage)
                .collect(Collectors.joining(", "));
        return ResponseEntity.status(ErrorCode.VALIDATION_FAILED.status()).contentType(MediaType.APPLICATION_JSON)
                .body(new ApiResponse<>(false, null, message.isBlank() ? ErrorCode.VALIDATION_FAILED.defaultMessage() : message));
    }

    @ExceptionHandler({IllegalArgumentException.class, NoSuchElementException.class})
    public ResponseEntity<ApiResponse<Void>> handleBadRequest(RuntimeException e) {
        return ResponseEntity.badRequest().contentType(MediaType.APPLICATION_JSON).body(new ApiResponse<>(false, null, e.getMessage()));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
            MissingServletRequestParameterException.class, ConstraintViolationException.class,
            HandlerMethodValidationException.class})
    public ResponseEntity<ApiResponse<Void>> handleInvalidInput(Exception exception) {
        return ResponseEntity.badRequest().contentType(MediaType.APPLICATION_JSON)
                .body(new ApiResponse<>(false, null, ErrorCode.VALIDATION_FAILED.defaultMessage()));
    }

    @ExceptionHandler({ConcurrencyFailureException.class, OptimisticLockException.class,
            PessimisticLockException.class, LockTimeoutException.class})
    public ResponseEntity<ApiResponse<Void>> handleConcurrentModification(RuntimeException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON)
                .body(new ApiResponse<>(false, null, "다른 요청에서 변경되었습니다. 다시 조회해주세요."));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleUnexpected(Exception e) {
        // 받던 쪽이 연결을 끊었다(닫은 채팅 창). 답할 곳이 없고 서버 오류도 아니다. DB·Redis 연결이 끊긴 것은 IOException 그대로 오지 않아 아래에서 ERROR로 남는다
        if (e instanceof IOException && DISCONNECTED.checkAndLogClientDisconnectedException(e)) return null;
        if (e instanceof ErrorResponse errorResponse) {
            return ResponseEntity.status(errorResponse.getStatusCode()).contentType(MediaType.APPLICATION_JSON)
                    .body(new ApiResponse<>(false, null, "요청을 처리할 수 없습니다."));
        }
        // Exception type and stack locations identify failures without recording SQL or request secrets.
        LOGGER.error("Unhandled API failure: type={}, stack={}", e.getClass().getName(), e.getStackTrace());
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).contentType(MediaType.APPLICATION_JSON)
                .body(new ApiResponse<>(false, null, ErrorCode.INTERNAL_ERROR.defaultMessage()));
    }
}
