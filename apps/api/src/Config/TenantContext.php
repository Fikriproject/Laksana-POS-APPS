<?php
/**
 * Tenant / Store Context
 * Menyimpan identitas toko aktif per request yang diambil eksklusif dari JWT terverifikasi
 * atau hasil resolusi Kode Toko saat proses autentikasi.
 */

namespace App\Config;

class TenantContext
{
    public const DEFAULT_STORE_ID = '00000000-0000-4000-8000-000000000001';
    public const DEFAULT_STORE_CODE = 'laksana1';

    private static string $storeId = self::DEFAULT_STORE_ID;
    private static string $storeCode = self::DEFAULT_STORE_CODE;
    private static ?array $activeStore = null;

    public static function setStore(string $storeId, string $storeCode = '', ?array $storeRecord = null): void
    {
        $cleanId = trim($storeId);
        self::$storeId = $cleanId !== '' ? $cleanId : self::DEFAULT_STORE_ID;
        self::$storeCode = $storeCode !== '' ? strtolower(trim($storeCode)) : self::DEFAULT_STORE_CODE;
        self::$activeStore = $storeRecord;
    }

    public static function reset(): void
    {
        self::$storeId = self::DEFAULT_STORE_ID;
        self::$storeCode = self::DEFAULT_STORE_CODE;
        self::$activeStore = null;
    }

    public static function getStoreId(): string
    {
        return self::$storeId;
    }

    public static function getStoreCode(): string
    {
        return self::$storeCode;
    }

    public static function getActiveStore(): ?array
    {
        return self::$activeStore;
    }

    public static function getAppMode(): string
    {
        $mode = strtolower(trim((string) ($_ENV['APP_MODE'] ?? getenv('APP_MODE') ?: 'local')));
        return $mode === 'saas' ? 'saas' : 'local';
    }

    public static function isSaasMode(): bool
    {
        return self::getAppMode() === 'saas';
    }
}
