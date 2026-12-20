# دليل تشغيل ونشر نظام المركز الطبي (Server Deployment Guide)

تم تجهيز جميع ملفات السيرفر لتشغيل النظام في بيئة الإنتاج بأحد خيارين: **Docker Compose (الأسرع والأسهل)** أو **سيرفر Linux/VPS مباشر باستخدام PM2 + Nginx**.

---

## المتطلبات الأساسية
- **خيار Docker**: تثبيت `Docker` و `Docker Compose` فقط.
- **خيار VPS مباشر (Ubuntu 22.04/24.04)**:
  - `Node.js 20+`
  - `PostgreSQL 15/16`
  - `PM2` (`npm install -g pm2`)
  - `Nginx` + `Certbot` لشهادة SSL

---

## 1) تجهيز ملف البيئة `.env`
انسخ ملف القالب وأضف بياناتك الحقيقية (لا ترفع ملف `.env` أبداً إلى Git):

```bash
cp .env.example .env
nano .env
```

أهم المتغيرات المطلوبة:
- `SQL_HOST` / `SQL_PORT` / `SQL_USER` / `SQL_PASSWORD` / `SQL_DB_NAME`
- `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` (لأمر مزامنة الجداول `npm run db:push`)
- `GEMINI_API_KEY` (مفتاح الذكاء الاصطناعي للمساعد الذكي — اختياري إذا لم تُستخدم أدوات الذكاء الاصطناعي)
- `SERVER_ACTION_ALLOWED_ORIGINS` (ضع الدومين الخاص بك مثل `erp.yourclinic.com`)
- `FIREBASE_SERVICE_ACCOUNT_JSON` (اختياري عند التشغيل على سيرفر خارجي؛ يمكن تركه فارغاً إذا كنت تستخدم إعدادات المشروع في `firebase-applet-config.json`)

> **ملاحظة مهمة لمصادقة Firebase**: بعد ربط الدومين الخاص بك، أضف الدومين داخل لوحة Firebase Console تحت:
> `Authentication -> Settings -> Authorized domains`

---

## 2) التشغيل السريع عبر Docker Compose (مستحسن)

1. تأكد من ضبط `SQL_HOST=postgres` وكلمة مرور قوية في `SQL_PASSWORD` داخل `.env`.
2. شغّل الحاويات:
   ```bash
   docker compose up -d --build
   ```
3. لمزامنة جداول قاعدة البيانات لأول مرة (من السيرفر بعد تشغيل حاوية PostgreSQL أو من بيئة Node):
   ```bash
   npm run db:push
   ```
4. تحقق من جاهزية السيرفر وقاعدة البيانات:
   ```bash
   curl http://127.0.0.1:3000/api/health
   ```
   يجب أن يعيد `{"status":"ok","database":"connected",...}`.

---

## 3) التشغيل المباشر على سيرفر Ubuntu VPS (PM2 + Nginx + SSL)

1. امنح سكربت النشر صلاحية التنفيذ ثم شغّله:
   ```bash
   chmod +x deploy/setup-server.sh
   ./deploy/setup-server.sh
   ```
2. لتفعيل التشغيل التلقائي بعد إعادة تشغيل السيرفر:
   ```bash
   pm2 startup
   pm2 save
   ```
3. إعداد Nginx وربط الدومين:
   ```bash
   sudo cp deploy/nginx.conf /etc/nginx/sites-available/medical-erp
   sudo nano /etc/nginx/sites-available/medical-erp   # استبدل your-domain.com بدومينك
   sudo ln -s /etc/nginx/sites-available/medical-erp /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```
4. تفعيل شهادة HTTPS مجانية عبر Let's Encrypt:
   ```bash
   sudo certbot --nginx -d your-domain.com -d www.your-domain.com
   ```

---

## 4) النسخ الاحتياطي اليومي لقاعدة البيانات

**في حالة Docker:**
```bash
docker exec medical_erp_postgres pg_dump -U erp_user medical_erp > backup_$(date +%F).sql
```

**في حالة PostgreSQL مباشر:**
```bash
pg_dump -U erp_user -h localhost medical_erp > backup_$(date +%F).sql
```
