    // Feedback is isolated from private books, stored text only, and guarded by
    // a per-verified-account atomic lock (minimum 60s, at most 5 per Taipei day).
    function feedbackLock(uid) {
      return /databases/$(database)/documents/avFeedbackLimits/$(uid);
    }
    function feedbackPath(key) {
      return /databases/$(database)/documents/avFeedback/$(key);
    }
    function feedbackId(id) {
      return id is string && id.matches('^[a-f0-9]{32}$');
    }
    function feedbackOwnedKey(key) {
      return verified() && request.auth.uid.matches('^[A-Za-z0-9_-]{1,128}$') &&
        key.matches('^' + request.auth.uid + '_[a-f0-9]{32}$');
    }
    function feedbackCategories(c) {
      return c is list && c.size() > 0 && c.size() <= 7 && c.toSet().size() == c.size() &&
        c.hasOnly(['destination','place','correction','tool','feature','bug','other']);
    }
    function feedbackValidCreate(f, uid) {
      return f.keys().hasAll(['ownerUid','email','categories','message','wantsReply','createdAt','updatedAt','state']) &&
        f.keys().hasOnly(['ownerUid','email','categories','message','wantsReply','createdAt','updatedAt','state']) &&
        f.ownerUid == uid && f.email == request.auth.token.email.lower() && f.email.size() <= 254 &&
        feedbackCategories(f.categories) && f.message is string && f.message.size() > 0 &&
        f.message.size() <= 2000 && f.message.matches('(?s).*\\S.*') &&
        f.wantsReply is bool && f.createdAt == request.time && f.updatedAt == request.time &&
        f.state == 'pending';
    }
    function feedbackGateValid(g) {
      return g.keys().hasAll(['lastId','day','count','at']) &&
        g.keys().hasOnly(['lastId','day','count','at']) &&
        feedbackId(g.lastId) && g.day == opsDay() && g.count is int &&
        g.count >= 1 && g.count <= 5 && g.at == request.time;
    }
    function feedbackFreshRow(uid, id) {
      let path = feedbackPath(uid + '_' + id);
      return !exists(path) && getAfter(path).data.createdAt == request.time;
    }
    function feedbackDifferent(uid, old, next) {
      let previous = get(feedbackPath(uid + '_' + old.lastId)).data;
      let incoming = getAfter(feedbackPath(uid + '_' + next.lastId)).data;
      return request.time >= old.at + duration.value(1,'d') ||
        incoming.message != previous.message || incoming.wantsReply != previous.wantsReply ||
        incoming.categories.toSet() != previous.categories.toSet();
    }
    function feedbackLinkedLock(key) {
      let gate = getAfter(feedbackLock(request.auth.uid)).data;
      return gate.at == request.time && key == request.auth.uid + '_' + gate.lastId;
    }
    match /avFeedbackLimits/{uid} {
      allow get: if owner(uid);
      allow list, delete: if false;
      allow create: if owner(uid) && verified() &&
        feedbackGateValid(request.resource.data) && request.resource.data.count == 1 &&
        feedbackFreshRow(uid,request.resource.data.lastId);
      allow update: if owner(uid) && verified() &&
        feedbackGateValid(request.resource.data) &&
        request.time >= resource.data.at + duration.value(60,'s') &&
        request.resource.data.count == (request.resource.data.day == resource.data.day ? resource.data.count + 1 : 1) &&
        request.resource.data.lastId != resource.data.lastId &&
        feedbackFreshRow(uid,request.resource.data.lastId) &&
        feedbackDifferent(uid,resource.data,request.resource.data);
    }
    match /avFeedback/{key} {
      allow get: if opsAdmin() || feedbackOwnedKey(key);
      allow list: if request.query.limit != null &&
        ((opsAdmin() && request.query.limit <= 301) ||
          (verified() && request.query.limit <= 26 && resource.data.ownerUid == request.auth.uid));
      allow create: if feedbackOwnedKey(key) &&
        feedbackValidCreate(request.resource.data,request.auth.uid) && feedbackLinkedLock(key);
      allow update: if opsAdmin() && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['state','updatedAt']) &&
        request.resource.data.updatedAt == request.time &&
        request.resource.data.state in ['pending','active','done','declined'];
      allow delete: if false;
    }
    match /avFeedbackNotes/{key} {
      allow get: if opsAdmin();
      allow list, delete: if false;
      allow create, update: if opsAdmin() && exists(feedbackPath(key)) &&
        request.resource.data.keys().hasAll(['note','updatedAt']) &&
        request.resource.data.keys().hasOnly(['note','updatedAt']) &&
        request.resource.data.note is string && request.resource.data.note.size() <= 2000 &&
        request.resource.data.updatedAt == request.time;
    }
    // Release notification settings are private and separate from trip data.
    match /avUpdateNoticeStates/{uid} {
      function validNotice() {
        let r = request.resource.data;
        return r.keys().hasAll(['enabled','cursor','lastDay','introSeen','updatedAt']) &&
          r.keys().hasOnly(['enabled','cursor','lastDay','introSeen','updatedAt']) &&
          r.enabled is bool && r.cursor is int && r.cursor >= 0 && r.cursor <= 2147483647 &&
          r.lastDay is string && (r.lastDay == '' || r.lastDay.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) &&
          r.introSeen is bool && r.updatedAt == request.time;
      }
      function firstNotice() {
        let r = request.resource.data;
        return r.enabled && r.cursor > 0 && r.lastDay == opsDay() && r.introSeen;
      }
      function initialDisable() {
        let r = request.resource.data;
        return !r.enabled && r.cursor == 0 && r.lastDay == '' && !r.introSeen;
      }
      function laterNotice() {
        let r = request.resource.data;
        return resource.data.enabled && r.enabled && r.cursor > resource.data.cursor &&
          resource.data.lastDay < opsDay() && r.lastDay == opsDay() && r.introSeen;
      }
      function noticePreferenceOnly() {
        return request.resource.data.diff(resource.data).affectedKeys().hasOnly(['enabled','updatedAt']) &&
          request.resource.data.enabled != resource.data.enabled;
      }
      allow get: if owner(uid);
      allow list, delete: if false;
      allow create: if owner(uid) && validNotice() && (firstNotice() || initialDisable());
      allow update: if owner(uid) && validNotice() && (laterNotice() || noticePreferenceOnly());
    }
