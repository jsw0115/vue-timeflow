// MySQL처럼 기본 격리 수준이 REPEATABLE READ인 연결을 준다. 겹친 요청 시험이 쓴다.
package kr.timebar.diary.feature;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.datasource.DelegatingDataSource;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;

/**
 * H2 기본값(READ COMMITTED)으로는 잠그기 전에 읽어 옛 시점에 묶이는 문제가 드러나지 않는다.
 * 이 수준에서 H2는 옛 시점을 본 트랜잭션이 그 뒤에 바뀐 행을 잠그면 오류를 낸다. MySQL은 오류 없이 옛 값을 보므로 결과까지 같지는 않다.
 */
public class RepeatableReadDataSource {
    @Bean @Primary DataSource repeatableRead(@Qualifier("dataSource") DataSource source) {
        return new DelegatingDataSource(source) {
            @Override public Connection getConnection() throws SQLException {
                var connection = super.getConnection();
                connection.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
                return connection;
            }
        };
    }
}
