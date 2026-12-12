-- Пароль ниже предназначен для локальной учебной базы. Поменяйте его перед запуском.
CREATE DATABASE IF NOT EXISTS bbmo_01_23 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'student'@'localhost' IDENTIFIED BY 'change-this-local-password';
GRANT ALL PRIVILEGES ON bbmo_01_23.* TO 'student'@'localhost';
