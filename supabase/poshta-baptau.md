# Поштамен кіру (iCloud, Mail.ru т.б.) — Supabase баптауы

Оқушы поштасын жазады → Supabase оған 6 санды код жібереді → оқушы кодты жазып кіреді.
Хатты Gmail арқылы жібереміз (тегін, күніне 500 хатқа дейін).

## 1. Gmail-де «қолданба құпия сөзі» (App password)

Бұл — сіздің негізгі құпия сөзіңіз емес, тек хат жіберуге арналған бөлек 16 әріпті кілт.

1. Хат жіберетін Gmail-мен кіріп, https://myaccount.google.com/apppasswords ашыңыз
   (2 қадамды растау қосулы болуы керек).
2. Атауына `Supabase` деп жазып, **Create** басыңыз.
3. Шыққан 16 әріпті кілтті көшіріп алыңыз (бос орындарсыз). Оны чатқа жазбаңыз.

## 2. Supabase → Authentication → Emails → SMTP Settings

**Enable custom SMTP** қосыңыз да, мыналарды жазыңыз:

| Өріс | Мәні |
|---|---|
| Sender email | хат жіберетін Gmail |
| Sender name | Самандармен тарих |
| Host | smtp.gmail.com |
| Port | 465 |
| Username | сол Gmail |
| Password | 1-қадамдағы 16 әріпті кілт |

**Save** басыңыз.

## 3. Supabase → Authentication → Emails → Templates

Екі үлгіні өзгертеміз: **Confirm signup** және **Magic link**. Екеуіне де бірдей:

**Subject:**

```
Кіру коды: {{ .Token }}
```

**Body (Source):**

```html
<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#1D1D1F">
  <h2 style="margin:0 0 8px">Самандармен тарих</h2>
  <p style="color:#6E6E73;margin:0 0 20px">«Дүниежүзі тарихы» курсына кіру коды:</p>
  <p style="font-size:34px;font-weight:700;letter-spacing:8px;margin:0 0 20px">{{ .Token }}</p>
  <p style="color:#6E6E73;margin:0">Кодты сайттағы терезеге жазыңыз. Бұл хатты сіз сұрамаған болсаңыз, жай елемеңіз.</p>
</div>
```

Әрқайсысында **Save** басыңыз.

## 4. Supabase → Authentication → Rate Limits

«Rate limit for sending emails» → `100` (сағатына) деп қойып, **Save**.
