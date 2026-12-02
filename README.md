# McrWhip

<p align="center">
  <img src="icon/logo.png" alt="McrWhip Logo" width="140" />
</p>

![Whip divider](assets/divider.png)

Kırbaçla, kısayolla: **Devam et!**

## Kurulum ve çalıştırma

### Tek Tık Otomatik Kurulum (Windows)
Klasördeki **`Kurulum.bat`** dosyasına çift tıkla:
- Node.js eksikse otomatik kurar,
- Gerekli paketleri ve Electron motorunu indirir/onarır,
- Masaüstüne ve Başlat Menüsü'ne **McrWhip** kısayolunu ekler ve uygulamayı başlatır.

### Manuel Kurulum
```bash
npm install
npm start
```

Global kurulum:

```bash
npm install -g .
mcrwhip
```

Linux kullanıyorsan klavye otomasyonu için `xdotool` gerekir:

```bash
sudo apt install xdotool
```

## Kontroller

- **Tray ikonuna sol tık:** Kırbaç çıkar / bırak.
- **Fareyi hızla salla:** Kırbaç şaklar, aktif pencereye ayarladığın metin yazılır (varsayılan: `"Devam et"` / `"Hızlı"`).
- **Kırbaç varken fareye tıkla:** Kırbacı bırakır.

## Ayarlar paneli

Tray ikonuna **sağ tık → Ayarlar…** (ilk çalıştırmada otomatik açılır, `mcrwhip --settings` ile de açılır).

- **Kırbaç:** yazılacak metinler, rastgele/sıralı seçim, önce Ctrl+C / Esc / hiçbiri, Enter, ses, şaklama eşiği, bekleme süresi.
- **F1–F9 kısayolları:** her tuşa bir metin ata; basınca aktif pencereye yazılır. Türkçe karakterler (`ı ş ğ ü ö ç`) desteklenir.
- Panel odaktayken kısayollar geçici olarak devre dışıdır.
