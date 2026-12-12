// Google Apps Script relay for the website's owner-only service notifications.
function doPost(event) {
  var id = '';
  var lock = LockService.getScriptLock();
  var claimed = false;
  var properties = PropertiesService.getScriptProperties();
  try {
    if (!event.postData || event.postData.contents.length > 10000) throw new Error('Invalid request');
    var request = JSON.parse(event.postData.contents);
    id = request.id;
    if (typeof id !== 'string' || !/^[a-f0-9]{48}$/.test(id)) throw new Error('Invalid reference');
    if (request.kind === 'approved-plan') return sendApprovedAgreement(request);
    var customer = request.customer;
    var keys = ['name', 'email', 'phone', 'street', 'city', 'state', 'zip'];
    keys.forEach(function(key) {
      if (!customer || typeof customer[key] !== 'string' || !customer[key].trim() || customer[key].length > 200) throw new Error('Invalid contact');
    });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new Error('Invalid email');
    var scopes = {'exterior': 'Exterior windows', 'inside-and-out': 'Interior and exterior windows', 'unsure': 'Help choosing services'};
    var storefront = request.kind === 'storefront-signup';
    if (!storefront && request.kind !== 'residential-estimate') throw new Error('Invalid request type');
    if (storefront) {
      if (typeof customer.businessName !== 'string' || !customer.businessName.trim() || customer.businessName.length > 160) throw new Error('Invalid business');
      if (!Array.isArray(request.services) || request.services.length > 10 || !request.services.every(function(service) {return typeof service === 'string' && service.length <= 1000;})) throw new Error('Invalid services');
      if (!Number.isSafeInteger(request.monthlyCents) || request.monthlyCents < 0 || !Number.isSafeInteger(request.oneTimeCents) || request.oneTimeCents < 0) throw new Error('Invalid estimate');
    } else {
      if (!Object.prototype.hasOwnProperty.call(scopes, request.scope)) throw new Error('Invalid scope');
      if (typeof request.details !== 'string' || request.details.length > 2000) throw new Error('Invalid details');
    }
    if (typeof request.createdAt !== 'string' || !isFinite(Date.parse(request.createdAt))) throw new Error('Invalid date');
    if (!lock.tryLock(5000)) return relayResult(id, 'retry');
    var key = 'request-' + id;
    var prior = properties.getProperty(key);
    if (prior === 'sent') return relayResult(id, 'sent');
    if (prior) return relayResult(id, 'review_required');
    if (MailApp.getRemainingDailyQuota() < 1) return relayResult(id, 'retry');
    properties.setProperty(key, 'sending');
    claimed = true;
    var received = Utilities.formatDate(new Date(request.createdAt), 'America/New_York', 'MMM d, yyyy h:mm a');
    var lines = [
      storefront ? 'A new storefront signup was submitted on the Samson website.' : 'A new residential free-estimate request was submitted on the Samson website.',
      '',
      'Please follow up within 24 hours.',
      '',
      'Name: ' + customer.name,
      'Email: ' + customer.email,
      'Phone: ' + customer.phone,
      'Property: ' + customer.street + ', ' + customer.city + ', ' + customer.state + ' ' + customer.zip,
      storefront ? 'Business: ' + customer.businessName : 'Requested cleaning: ' + scopes[request.scope],
      '',
      storefront ? 'Selected services:' : 'Property details:',
      storefront ? request.services.join('\n') : request.details || 'No additional details provided.',
      storefront ? 'Estimated monthly service: $' + (request.monthlyCents / 100).toFixed(2) : '',
      storefront ? 'Selected one-time work: $' + (request.oneTimeCents / 100).toFixed(2) : '',
      storefront && typeof request.ownerReviewUrl === 'string' && /^https:\/\/www\.samsonwindowcleaning\.com\/storefront\/review#id=[a-f0-9]{48}&access=\d{10}\.[A-Za-z0-9_-]{43}$/.test(request.ownerReviewUrl) ? 'Private owner review and photos: ' + request.ownerReviewUrl : '',
      '',
      'Received: ' + received + ' Eastern',
      'Request reference: ' + id
    ];
    MailApp.sendEmail({
      to: 'zach@samsonwindowcleaning.com',
      replyTo: customer.email,
      name: 'Samson Website',
      subject: (storefront ? 'New storefront signup — ' : 'New residential estimate request — ') + customer.name.replace(/[\r\n]/g, ' '),
      body: lines.join('\n')
    });
    properties.setProperty(key, 'sent');
    return relayResult(id, 'sent');
  } catch (error) {
    if (claimed) properties.setProperty('request-' + id, 'review_required');
    return relayResult(id, claimed ? 'review_required' : 'retry');
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function relayResult(id, status) {
  return ContentService.createTextOutput(JSON.stringify({id: id, status: status})).setMimeType(ContentService.MimeType.JSON);
}

// Customer destinations and content come only from an authenticated read of
// the owner's saved approval. The public caller cannot supply a recipient.
function sendApprovedAgreement(request) {
  var id = request.id;
  var lock = LockService.getScriptLock();
  var properties = PropertiesService.getScriptProperties();
  var key = 'approved-agreement-' + id;
  var claimed = false;
  try {
    if (typeof id !== 'string' || !/^[a-f0-9]{48}$/.test(id) || typeof request.mailAccess !== 'string' || !/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(request.mailAccess)) throw new Error('Invalid approval');
    if (!lock.tryLock(5000)) return relayResult(id, 'retry');
    var prior = properties.getProperty(key);
    if (prior === 'sent') return relayResult(id, 'sent');
    if (prior) return relayResult(id, 'review_required');
    if (MailApp.getRemainingDailyQuota() < 1) return relayResult(id, 'retry');
    var response = UrlFetchApp.fetch('https://www.samsonwindowcleaning.com/api/checkout/agreement-email?id=' + id, {
      method: 'get',
      headers: {'X-Samson-Agreement-Mail-Access': request.mailAccess},
      followRedirects: false,
      muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200) throw new Error('Approval not verified');
    var contents = response.getContentText();
    if (contents.length > 16000) throw new Error('Message too large');
    var message = JSON.parse(contents);
    if (message.id !== id || typeof message.recipient !== 'string' || message.recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(message.recipient)) throw new Error('Approval recipient invalid');
    if (typeof message.subject !== 'string' || message.subject.length > 200 || !/^Your Samson/.test(message.subject) || /[\r\n]/.test(message.subject) || typeof message.body !== 'string' || !message.body || message.body.length > 14000) throw new Error('Approval message invalid');
    properties.setProperty(key, 'sending');
    claimed = true;
    MailApp.sendEmail({to: message.recipient, replyTo: 'zach@samsonwindowcleaning.com', name: 'Samson Window Cleaning', subject: message.subject, body: message.body});
    properties.setProperty(key, 'sent');
    return relayResult(id, 'sent');
  } catch (error) {
    if (claimed) properties.setProperty(key, 'review_required');
    return relayResult(id, claimed ? 'review_required' : 'retry');
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
