<?php
/**
 * CORS Configuration
 */

namespace App\Config;

class Cors
{
    /**
     * Memeriksa apakah Origin termasuk dalam whitelist resmi atau same-host.
     */
    public static function isOriginAllowed(string $httpOrigin): bool
    {
        if ($httpOrigin === '') {
            return false;
        }

        $parsedOrigin = parse_url($httpOrigin);
        if (!$parsedOrigin || empty($parsedOrigin['scheme']) || empty($parsedOrigin['host'])) {
            return false;
        }

        $configured = (string) ($_ENV['CORS_ORIGIN'] ?? getenv('CORS_ORIGIN') ?: '');
        if ($configured !== '' && $configured !== '*') {
            $allowedList = array_filter(array_map('trim', explode(',', $configured)));
            foreach ($allowedList as $allowed) {
                if (strcasecmp(rtrim($httpOrigin, '/'), rtrim($allowed, '/')) === 0) {
                    return true;
                }
            }
        }

        // Izinkan same-origin host (domain produksi sendiri)
        $serverHost = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
        if ($serverHost !== '') {
            $originHost = strtolower($parsedOrigin['host'] . (isset($parsedOrigin['port']) ? ':' . $parsedOrigin['port'] : ''));
            $serverHostNoPort = strtolower(explode(':', $serverHost)[0]);
            if ($originHost === $serverHost || strtolower($parsedOrigin['host']) === $serverHostNoPort) {
                return true;
            }
        }

        // Izinkan localhost / loopback hanya saat mode debug lokal
        $isDebug = filter_var($_ENV['API_DEBUG'] ?? getenv('API_DEBUG') ?: false, FILTER_VALIDATE_BOOLEAN);
        $hostLower = strtolower($parsedOrigin['host']);
        if ($isDebug && in_array($hostLower, ['localhost', '127.0.0.1'], true)) {
            return true;
        }

        return false;
    }

    public static function headers(): void
    {
        $httpOrigin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
        $configuredOrigin = trim((string) ($_ENV['CORS_ORIGIN'] ?? getenv('CORS_ORIGIN') ?: ''));

        header('Vary: Origin');

        if ($httpOrigin !== '') {
            if (self::isOriginAllowed($httpOrigin)) {
                header("Access-Control-Allow-Origin: {$httpOrigin}");
                header('Access-Control-Allow-Credentials: true');
            }
        } elseif ($configuredOrigin !== '' && $configuredOrigin !== '*') {
            $firstAllowed = trim(explode(',', $configuredOrigin)[0]);
            if ($firstAllowed !== '') {
                header("Access-Control-Allow-Origin: {$firstAllowed}");
                header('Access-Control-Allow-Credentials: true');
            }
        }

        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
        header('Content-Type: application/json; charset=UTF-8');

        // Handle preflight requests
        if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
            if ($httpOrigin !== '' && !self::isOriginAllowed($httpOrigin)) {
                http_response_code(403);
                exit();
            }
            http_response_code(200);
            exit();
        }
    }
}
