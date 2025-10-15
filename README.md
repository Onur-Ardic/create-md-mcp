# Context7 MCP Server

Bu MCP (Model Context Protocol) server'ı, Context7 API'sini kullanarak kütüphane dokümantasyonlarına erişim sağlar.

## Özellikler

- **Library ID Çözme**: Kütüphane adından Context7 uyumlu library ID bulma
- **Dokümantasyon Getirme**: Belirli kütüphanelerin güncel dokümantasyonlarını alma
- **Konu Odaklı Arama**: Belirli konularda (hooks, routing vb.) odaklanmış dokümantasyon

## Kurulum

```bash
npm install
npm run build
```

## Kullanım

### Development modunda çalıştırma:

```bash
npm run dev
```

### Production modunda çalıştırma:

```bash
npm run build
npm start
```

## Mevcut Tools

### 1. resolve_library_id

Kütüphane adını Context7 uyumlu library ID'ye çevirir.

**Parametreler:**

- `libraryName` (string): Aranacak kütüphane adı

**Örnek:**

```json
{
  "name": "resolve_library_id",
  "arguments": {
    "libraryName": "react"
  }
}
```

### 2. get_library_docs

Context7 library ID kullanarak dokümantasyon getirir.

**Parametreler:**

- `context7CompatibleLibraryID` (string): Context7 uyumlu library ID
- `topic` (string, opsiyonel): Odaklanılacak konu
- `tokens` (number, opsiyonel): Maksimum token sayısı (varsayılan: 5000)

**Örnek:**

```json
{
  "name": "get_library_docs",
  "arguments": {
    "context7CompatibleLibraryID": "/facebook/react",
    "topic": "hooks",
    "tokens": 3000
  }
}
```

## MCP Client Konfigürasyonu

Bu server'ı MCP client'ınızda kullanmak için:

```json
{
  "mcpServers": {
    "context7": {
      "command": "node",
      "args": ["path/to/your/build/index.js"]
    }
  }
}
```

## Geliştirme

TypeScript ile yazılmış, ES modül formatını kullanır. Geliştirme sırasında `tsx` ile direkt çalıştırılabilir.

## API Endpoint'leri

Server şu Context7 API endpoint'lerini kullanır:

- `GET /search` - Kütüphane arama
- `GET /docs` - Dokümantasyon getirme
