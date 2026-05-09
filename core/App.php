<?php

declare(strict_types=1);

namespace TBY\Core;

use PDO;
use Throwable;

/**
 * TBY Core Application Bootstrap
 * Professional, high-standard application container
 */
final class App
{
    private static ?self $instance = null;
    private array $config = [];
    private ?PDO $db = null;

    private function __construct()
    {
        $this->loadConfig();
    }

    public static function getInstance(): self
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    private function loadConfig(): void
    {
        $envFile = __DIR__ . '/../.env';
        if (!is_readable($envFile)) {
            $envFile = dirname(__DIR__, 2) . '/.env';
        }

        if (is_readable($envFile)) {
            foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) continue;

                [$key, $value] = explode('=', $line, 2);
                $this->config[trim($key)] = trim($value, " \t\n\r\"'");
            }
        }
    }

    public function getConfig(string $key, string $default = ''): string
    {
        return $this->config[$key] ?? getenv($key) ?: $default;
    }

    public function getDatabase(): PDO
    {
        if ($this->db === null) {
            $host = $this->getConfig('DB_HOST');
            $name = $this->getConfig('DB_NAME');
            $user = $this->getConfig('DB_USER');
            $pass = $this->getConfig('DB_PASS');

            $this->db = new PDO(
                "mysql:host=$host;dbname=$name;charset=utf8mb4",
                $user,
                $pass,
                [
                    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES   => false,
                    PDO::ATTR_TIMEOUT            => 5,
                ]
            );
        }
        return $this->db;
    }

    public function isDebug(): bool
    {
        return filter_var($this->getConfig('APP_DEBUG', 'false'), FILTER_VALIDATE_BOOLEAN);
    }
}