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
    if (request.kind === 'commercial-assessment') return sendCommercialAssessment(request);
    if (request.kind === 'callback-request') return sendCallbackRequest(request);
    var customer = request.customer;
    var keys = ['name', 'email', 'phone', 'street', 'city', 'state', 'zip'];
    keys.forEach(function(key) {
      if (!customer || typeof customer[key] !== 'string' || !customer[key].trim() || customer[key].length > 200) throw new Error('Invalid contact');
    });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new Error('Invalid email');
    var scopes = {'exterior': 'Exterior windows', 'inside-and-out': 'Interior and exterior windows', 'unsure': 'Help choosing services', 'gutter-cleaning': 'Gutter cleaning', 'pressure-washing': 'Pressure washing', 'soft-washing': 'Soft washing'};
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

// A callback is a contact-only request. It cannot choose a recipient, create a
// customer account, or authorize billing, texts or marketing.
function sendCallbackRequest(request) {
  var id = request.id;
  var lock = LockService.getScriptLock();
  var properties = PropertiesService.getScriptProperties();
  var key = 'callback-' + id;
  var claimed = false;
  try {
    var allowed = ['id', 'kind', 'customer', 'message', 'source', 'consentVersion', 'createdAt'];
    if (Object.keys(request).length !== allowed.length || Object.keys(request).some(function(field) {return allowed.indexOf(field) < 0;})) throw new Error('Invalid callback');
    if (typeof id !== 'string' || !/^[a-f0-9]{48}$/.test(id) || request.kind !== 'callback-request' || request.consentVersion !== 'callback-contact-2026-12-24-v1') throw new Error('Invalid callback');
    var customer = request.customer;
    if (!customer || Object.keys(customer).length !== 3 || Object.keys(customer).some(function(field) {return ['name', 'email', 'phone'].indexOf(field) < 0;})) throw new Error('Invalid contact');
    var limits = {name:100, email:200, phone:50};
    Object.keys(limits).forEach(function(field) {
      if (typeof customer[field] !== 'string' || !customer[field].trim() || customer[field].length > limits[field] || /[\x00-\x1f\x7f-\x9f]/.test(customer[field])) throw new Error('Invalid contact');
    });
    if (!/^[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(customer.email) || !/^\+1[2-9]\d{2}[2-9]\d{6}$/.test(customer.phone)) throw new Error('Invalid contact');
    if (typeof request.message !== 'string' || request.message.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(request.message)) throw new Error('Invalid message');
    if (request.source !== 'footer' && request.source !== 'popup') throw new Error('Invalid source');
    if (typeof request.createdAt !== 'string' || request.createdAt.length > 40 || !isFinite(Date.parse(request.createdAt))) throw new Error('Invalid date');
    if (!lock.tryLock(5000)) return relayResult(id, 'retry');
    var prior = properties.getProperty(key);
    if (prior === 'sent') return relayResult(id, 'sent');
    if (prior) return relayResult(id, 'review_required');
    if (MailApp.getRemainingDailyQuota() < 1) return relayResult(id, 'retry');
    properties.setProperty(key, 'sending');
    claimed = true;
    var lines = ['A customer requested a call from the Samson website.', '',
      'Name: ' + customer.name, 'Email: ' + customer.email, 'Phone: ' + customer.phone,
      'Request form: ' + (request.source === 'footer' ? 'Footer' : 'Callback popup'), '',
      'Message:', request.message || 'No additional message provided.', '',
      'Contact permission: Call or email about this request only. No text-message or marketing signup.',
      'Received: ' + Utilities.formatDate(new Date(request.createdAt), 'America/New_York', 'MMM d, yyyy h:mm a') + ' Eastern',
      'Request reference: ' + id];
    MailApp.sendEmail({to:'zach@samsonwindowcleaning.com', replyTo:customer.email, name:'Samson Website', subject:'New Samson callback request', body:lines.join('\n')});
    properties.setProperty(key, 'sent');
    return relayResult(id, 'sent');
  } catch (error) {
    if (claimed) properties.setProperty(key, 'review_required');
    return relayResult(id, claimed ? 'review_required' : 'retry');
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

// Commercial assessment submissions can notify only Samson's fixed owner address.
function sendCommercialAssessment(request) {
  var id = request.id;
  var lock = LockService.getScriptLock();
  var properties = PropertiesService.getScriptProperties();
  var key = 'request-' + id;
  var claimed = false;
  try {
    if (typeof id !== 'string' || !/^[a-f0-9]{48}$/.test(id)) throw new Error('Invalid reference');
    var customer = request.customer;
    ['name', 'email', 'phone'].forEach(function(field) {
      if (!customer || typeof customer[field] !== 'string' || !customer[field].trim() || customer[field].length > 200) throw new Error('Invalid contact');
    });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email) || /[\r\n]/.test(customer.email)) throw new Error('Invalid email');
    var assessment = request.assessment;
    var limits = {organization:160, address:500, type:100, buildings:300, scope:200, frequency:100, timing:300, role:300, media:1000, details:2000};
    Object.keys(limits).forEach(function(field) {
      if (!assessment || typeof assessment[field] !== 'string' || assessment[field].length > limits[field]) throw new Error('Invalid assessment');
    });
    ['organization', 'address', 'type', 'scope'].forEach(function(field) {if (!assessment[field].trim()) throw new Error('Incomplete assessment');});
    if (typeof request.createdAt !== 'string' || !isFinite(Date.parse(request.createdAt))) throw new Error('Invalid date');
    var reviewMatch = typeof request.ownerReviewUrl === 'string' && /^https:\/\/www\.samsonwindowcleaning\.com\/commercial-assessment\/review#id=([a-f0-9]{48})&access=\d{10}\.[A-Za-z0-9_-]{43}$/.exec(request.ownerReviewUrl);
    if (!reviewMatch || reviewMatch[1] !== id) throw new Error('Invalid private review');
    if (!lock.tryLock(5000)) return relayResult(id, 'retry');
    var prior = properties.getProperty(key);
    if (prior === 'sent') return relayResult(id, 'sent');
    if (prior) return relayResult(id, 'review_required');
    if (MailApp.getRemainingDailyQuota() < 1) return relayResult(id, 'retry');
    properties.setProperty(key, 'sending');
    claimed = true;
    var lines = [
      'A new commercial / HOA assessment request was submitted on the Samson website.', '',
      'Please follow up within 24 hours.', '',
      'Name: ' + customer.name, 'Email: ' + customer.email, 'Phone: ' + customer.phone,
      'Business or HOA: ' + assessment.organization, 'Property: ' + assessment.address,
      'Property type: ' + assessment.type, 'Buildings and stories: ' + (assessment.buildings || 'Not provided'),
      'Requested cleaning: ' + assessment.scope, 'Frequency: ' + (assessment.frequency || 'Not sure yet'),
      'Preferred timing: ' + (assessment.timing || 'Not provided'), 'Approving contact: ' + (assessment.role || 'Not provided'), '',
      'Photo or video links: ' + (assessment.media || 'None provided'), '',
      'Project details:', assessment.details || 'No additional details provided.', '',
      'Private owner review and optional property photos: ' + request.ownerReviewUrl, '',
      'Received: ' + Utilities.formatDate(new Date(request.createdAt), 'America/New_York', 'MMM d, yyyy h:mm a') + ' Eastern',
      'Request reference: ' + id
    ];
    MailApp.sendEmail({to:'zach@samsonwindowcleaning.com', replyTo:customer.email, name:'Samson Website', subject:'New commercial / HOA assessment — ' + customer.name.replace(/[\r\n]/g, ' '), body:lines.join('\n')});
    properties.setProperty(key, 'sent');
    return relayResult(id, 'sent');
  } catch (error) {
    if (claimed) properties.setProperty(key, 'review_required');
    return relayResult(id, claimed ? 'review_required' : 'retry');
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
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
