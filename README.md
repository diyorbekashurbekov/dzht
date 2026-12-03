# Дүние жүзі тарихы — курс платформасы

Бір мұғалімнің ақылы онлайн курсы. Оқушы Google арқылы кіреді, мұғалім оны Gmail-і бойынша қолмен ашады. Әр тақырыпта видео, Word блогы және тест бар. Бөлек бөлімде — ДЖТ нұсқалары.

- **Интернетке шығару:** [docs/ORNATU.md](docs/ORNATU.md)
- **Баптау атаулары:** [.env.example](.env.example)
- **Дерекқор кестелері:** [drizzle/0000_init.sql](drizzle/0000_init.sql)

## Өз компьютеріңізде ашу

Node.js 20.9 немесе жаңасы керек. Интернеттегі аккаунт керек емес: дерекқор да, Google кіруі де компьютерде жұмыс істейді.

1. `npm install`
2. `.env.local` файлы осындай болсын:

```
APP_URL=http://localhost:3000
ADMIN_EMAIL=samandarashirbekov@gmail.com
GOOGLE_CLIENT_ID=local-client
GOOGLE_CLIENT_SECRET=local-secret
MOCK_GOOGLE_ISSUER=http://localhost:4100
DATABASE_URL=postgres://postgres:postgres@localhost:54329/dzht
STORAGE_DRIVER=local
LOCAL_STORAGE_DIR=C:/dzht-media
```

3. Бірінші терезеде: `npm run local:services` (жабылмай тұрсын)
4. Екінші терезеде: `npm run db:migrate`, сосын `npm run dev`
5. Браузерде: http://localhost:3000. Кіру бетінде кез келген email жазуға болады.

## Тексеру

| Команда | Не тексереді |
| --- | --- |
| `npm run typecheck` | код жазылуындағы қателер |
| `npm test` | балл есептеу, Word оқу, белгі орны, видео қақпасы |
| `npm run build`, сосын `npm run test:e2e` | бүкіл жол: компьютер, Android, iPhone экраны |

Соңғысына `npm run local:services` қосулы тұруы керек. `.local/fixtures` ішінде `lesson.mp4` (60 секунд, 8 МБ-тан үлкен) және `short.mp4` (30 секунд) болсын. Ол тек `dzht_e2e` сынақ дерекқорын тазалайды.

## Жоба қалай құрылған

- `src/app` — беттер мен серверге сұраныстар
- `src/components` — экрандағы бөліктер (`admin/` — мұғалім жағы)
- `src/lib/access.ts` — кімге не ашық екенін шешетін жер
- `src/lib/assess` — тест, балл, нәтиже
- `src/lib/docx` — Word файлын бетке және сұраққа айналдыру
- `src/lib/storage` — жабық файл қоймасы
- `src/lib/upload.ts`, `src/lib/upload-queue.ts` — үлкен видеоны бөліктеп жүктеу: үзілсе жалғасады, бірнеше файл кезекпен жүреді
- `cloudflare/video-gate.js`, `src/lib/video-gate.ts` — видеоны Cloudflare-дан тікелей беретін қақпа
- `src/lib/watermark.ts` — су белгісінің орнын таңдау
- `src/lib/globe` — айналатын глобус; картасы `public/globe.png` (`scripts/globe-map.mjs` жасаған)
- `src/lib/place.ts` — тақырып атауындағы елді тауып, глобусты соған бұрады
