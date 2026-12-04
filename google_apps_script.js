/**
 * ==============================================================================
 * GOOGLE APPS SCRIPT (GAS) - LINE MESSAGING API & SUPABASE MIDDLEWARE
 * ระบบการจัดการธนาคารรีไซเคิล - โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ
 * (Updated: Complete QR Follow/Join Webhook + Push Action + Thailand +07:00 Time)
 * ==============================================================================
 *
 * วิธีการใช้งาน:
 * 1. ไปที่ https://script.google.com เปิดโครงการเดิมหรือสร้างใหม่
 * 2. คัดลอกโค้ดนี้ทั้งหมดไปวางทับในไฟล์ Code.gs แล้วกดบันทึก (Ctrl+S)
 *    (ระบบใส่ค่า LINE_CHANNEL_ACCESS_TOKEN, SUPABASE_URL, SUPABASE_KEY จากโค้ดเดิมไว้ให้พร้อมใช้งานทันที
 *     หากต้องการย้ายไปเก็บใน Script Properties สามารถเลือกฟังก์ชัน initScriptProperties แล้วกด Run 1 ครั้งได้)
 * 3. กด Deploy -> Manage Deployments -> Edit -> New version -> Deploy (Who has access: Anyone)
 * 4. นำ URL Web App (/exec) ไปใส่ใน LINE Developers Console -> Webhook URL และเปิด Use webhook
 */

const DEFAULT_CONFIG = {
  LINE_CHANNEL_ACCESS_TOKEN: '3ivhmZWjr8paPplNtfdrg4YBiNdcV8ujKpAgJK0jEcaRMBLdBxdmJwF50ehVmfTpp07fXyfYKhbE/Ppp75QuC9menyhBB78Qh6zU265+t+C9v1kuI2vW7OD7E8ToFUizxKZayCaA4+yawGJz2shYOQdB04t89/1O/w1cDnyilFU=',
  SUPABASE_URL: 'https://sbfqkhppknbqgobkyzed.supabase.co',
  SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNiZnFraHBwa25icWdvYmt5emVkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3MzA1NjAsImV4cCI6MjEwMTMwNjU2MH0.8uIYAZHO2eQGGtxu0TNCeVF7L8YAd5_GiUQFwQxNvF4'
};

const CONFIG = {
  LINE_CHANNEL_ACCESS_TOKEN: PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN') || DEFAULT_CONFIG.LINE_CHANNEL_ACCESS_TOKEN,
  SUPABASE_URL: PropertiesService.getScriptProperties().getProperty('SUPABASE_URL') || DEFAULT_CONFIG.SUPABASE_URL,
  SUPABASE_KEY: PropertiesService.getScriptProperties().getProperty('SUPABASE_KEY') || DEFAULT_CONFIG.SUPABASE_KEY
};

/**
 * (ตัวเลือกเสริม) รันฟังก์ชันนี้ 1 ครั้งเพื่อบันทึกค่าตั้งต้นทั้ง 3 รายการลง Script Properties อัตโนมัติ
 */
function initScriptProperties() {
  PropertiesService.getScriptProperties().setProperties(DEFAULT_CONFIG, false);
  Logger.log('✅ บันทึกค่า LINE_CHANNEL_ACCESS_TOKEN, SUPABASE_URL, SUPABASE_KEY ลง Script Properties เรียบร้อยแล้ว');
}

/**
 * สร้าง Timestamp ตามเวลาประเทศไทย (Asia/Bangkok, UTC+7)
 */
function getThailandISO_() {
  return Utilities.formatDate(new Date(), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ss'+07:00'");
}

/**
 * Health check endpoint สำหรับทดสอบการเชื่อมต่อจากหน้าเว็บ
 */
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: 200,
    ok: true,
    service: 'Recycle Bank LINE Gateway',
    timestamp: getThailandISO_()
  })).setMimeType(ContentService.MimeType.JSON);
}

/**
 * รับคำสั่งจาก WebApp (send_line) และ Webhook Event จาก LINE Messaging API
 */
function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);

    // 1. คำสั่งส่งข้อความ Push Notification จากหน้าเว็บแอป
    if (data.action === 'send_line') {
      const toId = String(data.to || '').trim();
      const messageText = String(data.message || '').trim();
      const token = String(data.token || CONFIG.LINE_CHANNEL_ACCESS_TOKEN || '').trim();

      if (!toId || !messageText) {
        return ContentService.createTextOutput(JSON.stringify({
          status: 400,
          message: 'Missing target recipient ID or message text'
        })).setMimeType(ContentService.MimeType.JSON);
      }
      if (!token || token === 'YOUR_LINE_CHANNEL_ACCESS_TOKEN') {
        return ContentService.createTextOutput(JSON.stringify({
          status: 401,
          message: 'Missing LINE Channel Access Token'
        })).setMimeType(ContentService.MimeType.JSON);
      }

      const pushRes = sendPushNotificationToLine(toId, messageText, token);
      return ContentService.createTextOutput(JSON.stringify(pushRes))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Webhook Events จาก LINE Messaging API (แสกน QR / เพิ่มเพื่อน / เชิญเข้ากลุ่ม / ส่งข้อความ)
    const events = data.events;
    if (!events || events.length === 0) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok', message: 'No events', timestamp: getThailandISO_() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event.type === 'follow') {
        handleFollowEvent(event);
      } else if (event.type === 'join') {
        handleJoinEvent(event);
      } else if (event.type === 'unfollow') {
        handleUnfollowEvent(event);
      } else if (event.type === 'message' && event.message && event.message.type === 'text') {
        handleTextMessage(event);
      }
    }

    return ContentService.createTextOutput(JSON.stringify({ status: 'success', timestamp: getThailandISO_() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    Logger.log('Error in doPost: ' + err.toString());
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * จัดการ Event เมื่อมีผู้แสกน QR Code เพิ่มเพื่อน (Follow)
 * บันทึกลง Supabase ทันทีด้วยเวลาประเทศไทย เพื่อให้หน้าเว็บเด้งแจ้งเตือนและแสดงบนสุดแบบเรียลไทม์
 */
function handleFollowEvent(event) {
  const userId = event.source && event.source.userId;
  if (!userId) return;

  const profile = getLineProfile(userId);
  const displayName = (profile && profile.displayName) ? profile.displayName : 'สมาชิกใหม่จาก LINE';

  saveLineUserToSupabase(userId, displayName, true, 'สมาชิกใหม่จาก LINE');

  if (event.replyToken) {
    const welcomeMsg =
      `♻️ ยินดีต้อนรับคุณ ${displayName}\n` +
      `เข้าสู่ระบบแจ้งเตือนธนาคารมูลฝอยรีไซเคิล รพ.๕๐ พรรษา มหาวชิราลงกรณ\n\n` +
      `✅ ระบบได้บันทึกรายชื่อของคุณเข้าสู่ระบบเรียบร้อยแล้ว\n` +
      `ท่านจะได้รับใบเสร็จรับเงินอิเล็กทรอนิกส์ผ่านทาง LINE นี้โดยอัตโนมัติ`;
    replyLineMessage(event.replyToken, welcomeMsg);
  }
}

/**
 * จัดการ Event เมื่อบอทถูกเชิญเข้ากลุ่ม LINE (Join)
 */
function handleJoinEvent(event) {
  const groupId = event.source && (event.source.groupId || event.source.roomId);
  if (!groupId) return;

  const summary = event.source.groupId ? getLineGroupSummary(groupId) : null;
  const groupName = (summary && summary.groupName) ? `[กลุ่ม] ${summary.groupName}` : `[กลุ่ม LINE] ${groupId.slice(0, 8)}`;

  saveLineUserToSupabase(groupId, groupName, true, 'กลุ่ม LINE ใหม่');

  if (event.replyToken) {
    replyLineMessage(
      event.replyToken,
      `✅ บอทธนาคารมูลฝอยรีไซเคิล รพ.๕๐ พรรษาฯ เข้าร่วมกลุ่ม "${groupName}" และลงทะเบียนกลุ่มเรียบร้อยแล้ว`
    );
  }
}

/**
 * จัดการ Event เมื่อผู้ใช้บล็อก/ยกเลิกการติดตาม (Unfollow)
 */
function handleUnfollowEvent(event) {
  const userId = event.source && event.source.userId;
  if (!userId) return;
  updateLineSubscribeInSupabase(userId, false);
}

/**
 * จัดการข้อความที่พิมพ์เข้ามาใน LINE
 */
function handleTextMessage(event) {
  const replyToken = event.replyToken;
  const userText = (event.message.text || '').trim();
  const source = event.source || {};
  const targetId = source.groupId || source.roomId || source.userId;
  if (!targetId) return;

  const lowerText = userText.toLowerCase();

  if (userText === 'ลงทะเบียน' || lowerText === 'register' || userText.indexOf('ลงทะเบียน') === 0) {
    let displayName = 'ผู้ใช้งาน LINE';
    let deptName = 'สมาชิกใหม่จาก LINE';

    if (source.groupId) {
      const summary = getLineGroupSummary(source.groupId);
      displayName = (summary && summary.groupName) ? `[กลุ่ม] ${summary.groupName}` : `[กลุ่ม LINE] ${source.groupId.slice(0, 8)}`;
    } else if (source.userId) {
      const profile = getLineProfile(source.userId);
      displayName = (profile && profile.displayName) ? profile.displayName : 'ผู้ใช้งาน LINE';
    }

    // ถ้าพิมพ์ "ลงทะเบียน ชื่อแผนก" ให้เก็บชื่อแผนกอัตโนมัติ
    const extraDept = userText.replace(/^ลงทะเบียน\s*/i, '').replace(/^register\s*/i, '').trim();
    if (extraDept) deptName = extraDept;

    saveLineUserToSupabase(targetId, displayName, true, deptName);

    const replyMessage =
      `✅ ระบบลงทะเบียนสำเร็จแล้ว!\n` +
      `ชื่อ: ${displayName}\n` +
      `หน่วยงาน: ${deptName}\n` +
      `ยินดีต้อนรับสู่ระบบแจ้งเตือนธนาคารรีไซเคิล รพ.๕๐ พรรษาฯ`;
    replyLineMessage(replyToken, replyMessage);
  } else if (userText === 'เช็คยอด' || lowerText === 'summary') {
    replyLineMessage(replyToken, '📊 สามารถดูรายงานสรุปยอดรีไซเคิลประจำเดือนได้ที่ WebApp ธนาคารรีไซเคิล รพ.๕๐ พรรษาฯ');
  } else if (source.userId && !source.groupId) {
    // บันทึก/อัปเดตโปรไฟล์ผู้ส่งข้อความเข้า Supabase อัตโนมัติ (เผื่อกรณีเพิ่มเพื่อนก่อนเปิด Webhook)
    const profile = getLineProfile(source.userId);
    if (profile && profile.displayName) {
      ensureLineUserInSupabase(source.userId, profile.displayName);
    }
  }
}

/**
 * ส่งข้อความ Push Notification ไปยังผู้ใช้งานส่วนตัว หรือ LINE กลุ่ม
 */
function sendPushNotificationToLine(toId, messageText, overrideToken) {
  const url = 'https://api.line.me/v2/bot/message/push';
  const token = overrideToken || CONFIG.LINE_CHANNEL_ACCESS_TOKEN;
  const payload = {
    to: toId,
    messages: [{ type: 'text', text: messageText }]
  };

  const options = {
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const response = UrlFetchApp.fetch(url, options);
  const code = response.getResponseCode();
  const body = response.getContentText();
  Logger.log('LINE Push Response (' + code + '): ' + body);
  return { status: code, body: body };
}

/**
 * ตอบกลับข้อความอัตโนมัติ (Reply)
 */
function replyLineMessage(replyToken, messageText) {
  if (!replyToken) return;
  const url = 'https://api.line.me/v2/bot/message/reply';
  const payload = {
    replyToken: replyToken,
    messages: [{ type: 'text', text: messageText }]
  };

  const options = {
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + CONFIG.LINE_CHANNEL_ACCESS_TOKEN
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  UrlFetchApp.fetch(url, options);
}

/**
 * ดึงโปรไฟล์ LINE User
 */
function getLineProfile(userId) {
  try {
    const url = 'https://api.line.me/v2/bot/profile/' + encodeURIComponent(userId);
    const options = {
      method: 'get',
      headers: { 'Authorization': 'Bearer ' + CONFIG.LINE_CHANNEL_ACCESS_TOKEN },
      muteHttpExceptions: true
    };
    const res = UrlFetchApp.fetch(url, options);
    if (res.getResponseCode() === 200) {
      return JSON.parse(res.getContentText());
    }
    return null;
  } catch (e) {
    Logger.log('getLineProfile error: ' + e.toString());
    return null;
  }
}

/**
 * ดึงชื่อกลุ่ม LINE Group Summary
 */
function getLineGroupSummary(groupId) {
  try {
    const url = 'https://api.line.me/v2/bot/group/' + encodeURIComponent(groupId) + '/summary';
    const options = {
      method: 'get',
      headers: { 'Authorization': 'Bearer ' + CONFIG.LINE_CHANNEL_ACCESS_TOKEN },
      muteHttpExceptions: true
    };
    const res = UrlFetchApp.fetch(url, options);
    if (res.getResponseCode() === 200) {
      return JSON.parse(res.getContentText());
    }
    return null;
  } catch (e) {
    Logger.log('getLineGroupSummary error: ' + e.toString());
    return null;
  }
}

/**
 * บันทึก/อัปเดตข้อมูลลง Supabase (line_users) ด้วยเวลาประเทศไทย (+07:00)
 */
function saveLineUserToSupabase(userId, displayName, subscribe, departmentName) {
  const url = CONFIG.SUPABASE_URL + '/rest/v1/line_users?on_conflict=user_id';
  const payload = {
    user_id: userId,
    display_name: displayName,
    subscribe: subscribe !== false,
    department_name: departmentName || 'สมาชิกใหม่จาก LINE',
    timestamp: getThailandISO_()
  };

  const options = {
    method: 'post',
    headers: {
      'apikey': CONFIG.SUPABASE_KEY,
      'Authorization': 'Bearer ' + CONFIG.SUPABASE_KEY,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates,return=representation'
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const res = UrlFetchApp.fetch(url, options);
  Logger.log('Supabase upsert line_users (' + res.getResponseCode() + '): ' + res.getContentText());
}

/**
 * เพิ่มรายชื่อเข้า Supabase เฉพาะกรณีที่ยังไม่มี user_id ในระบบ
 */
function ensureLineUserInSupabase(userId, displayName) {
  const checkUrl = CONFIG.SUPABASE_URL + '/rest/v1/line_users?user_id=eq.' + encodeURIComponent(userId) + '&select=user_id';
  const checkRes = UrlFetchApp.fetch(checkUrl, {
    method: 'get',
    headers: {
      'apikey': CONFIG.SUPABASE_KEY,
      'Authorization': 'Bearer ' + CONFIG.SUPABASE_KEY
    },
    muteHttpExceptions: true
  });
  try {
    const existing = JSON.parse(checkRes.getContentText());
    if (!existing || existing.length === 0) {
      saveLineUserToSupabase(userId, displayName, true, 'สมาชิกใหม่จาก LINE');
    }
  } catch (e) {
    Logger.log('ensureLineUserInSupabase error: ' + e.toString());
  }
}

/**
 * อัปเดตสถานะ subscribe เมื่อผู้ใช้บล็อก/ยกเลิกติดตาม
 */
function updateLineSubscribeInSupabase(userId, subscribe) {
  const url = CONFIG.SUPABASE_URL + '/rest/v1/line_users?user_id=eq.' + encodeURIComponent(userId);
  UrlFetchApp.fetch(url, {
    method: 'patch',
    headers: {
      'apikey': CONFIG.SUPABASE_KEY,
      'Authorization': 'Bearer ' + CONFIG.SUPABASE_KEY,
      'Content-Type': 'application/json'
    },
    payload: JSON.stringify({ subscribe: subscribe }),
    muteHttpExceptions: true
  });
}
