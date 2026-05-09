<?php
// ── react_assets.php ─────────────────────────────────────────────────────────
// Shared helpers for loading React build artefacts in PHP pages.
// Reads the Vite manifest so the hashed filename is always correct.

if (!function_exists('tabbyVersionedAssetUrl')) {
    function tabbyVersionedAssetUrl(string $path): string {
        $root = dirname(__FILE__);
        $full = rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . ltrim(str_replace('/', DIRECTORY_SEPARATOR, $path), DIRECTORY_SEPARATOR);
        if (file_exists($full)) {
            return $path . '?v=' . substr(md5_file($full), 0, 8);
        }
        return $path;
    }
}

if (!function_exists('tabbyReactBundle')) {
    function tabbyReactBundle(): string {
        $manifestPath = dirname(__FILE__) . '/dist/manifest.json';
        if (file_exists($manifestPath)) {
            $manifest = json_decode(file_get_contents($manifestPath), true);
            if (!empty($manifest['index.html']['file'])) {
                return '/dist/' . $manifest['index.html']['file'];
            }
        }
        // Fallback to glob — picks whichever index-*.js exists
        $glob = glob(dirname(__FILE__) . '/dist/assets/index-*.js');
        if ($glob) {
            return '/dist/assets/' . basename($glob[0]);
        }
        return '/dist/assets/index.js';
    }
}

if (!function_exists('tabbyReactAssetTags')) {
    function tabbyReactAssetTags(): void {
        $bundle = tabbyReactBundle();
        echo '<script type="module" crossorigin src="' . htmlspecialchars(tabbyVersionedAssetUrl($bundle), ENT_QUOTES, 'UTF-8') . '"></script>' . "\n";
    }
}
