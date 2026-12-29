# Database Setup & Configuration Guide

## Database Overview
* **Database Management System**: MySQL 8.0+
* **Database Name**: `smart_project_management`
* **Driver**: `com.mysql.cj.jdbc.Driver` (Provided in `lib/mysql-connector-j-9.7.0.jar`)
* **Connection Architecture**: JDBC with `PreparedStatement` parameterized queries and transaction commit/rollback controls.

---

## 1. Automated Setup (Recommended)
When you start the application, `repository.DatabaseConnection` attempts to connect to MySQL using the parameters specified in `resources/db.properties`.
If the database connection is successful, the application **automatically executes `database/schema.sql` and `database/sample_data.sql`** if tables have not yet been created.

---

## 2. Manual Setup via MySQL Command Line or Workbench

### Step 1: Open Terminal or MySQL Command Line Client
Log into your local MySQL server:
```bash
mysql -u root -p
```

### Step 2: Execute Schema Script
Run the schema creation script from the project root:
```sql
SOURCE database/schema.sql;
```
Or execute:
```bash
mysql -u root -p < database/schema.sql
```

### Step 3: Seed Sample Data
Execute the pre-configured sample data script:
```sql
SOURCE database/sample_data.sql;
```
Or execute:
```bash
mysql -u root -p < database/sample_data.sql
```

---

## 3. Configuring Database Credentials
Open `resources/db.properties` in any text editor:

```properties
# Database Configuration
db.url=jdbc:mysql://localhost:3306/smart_project_management?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC
db.user=root
db.password=YOUR_MYSQL_PASSWORD_HERE
db.driver=com.mysql.cj.jdbc.Driver

# Adaptive Allocation Engine Default Weights (Sum = 1.0)
allocation.weight.skill=0.40
allocation.weight.workload=0.25
allocation.weight.availability=0.20
allocation.weight.deadline=0.15

# Background Thread Intervals (Seconds)
monitor.deadline.interval=20
monitor.notification.interval=10
```

> **Security Note**: Never commit actual database passwords to version control. The repository contains empty default passwords for clean configuration.

---

## 4. Zero-Setup Offline In-Memory Cache Mode
For academic vivas and evaluations where MySQL may not be installed or the local password differs:
* The system features an **intelligent dual-mode repository layer**.
* If `DatabaseConnection` detects that MySQL is offline or access is denied, it gracefully switches to the **in-memory repository cache mode**.
* All 14 Swing UI screens, calculation algorithms, What-If simulations, reports, file exports, and all 19 automated test cases function with 100% fidelity without crashing or throwing database connection popups.
