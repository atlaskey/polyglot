class page {
  currentData = []
  studyLang = "en"
  currentLevel = 1000
  currentTestItem =  null
  isPlaying = false
  isPaused = false
  playQueue = []
  testQueue = []
  currentIndex = 0
  playTimer = null
  recognition = null
  isRecording = false
  isConnected = false
  
  currentAudio = null;
  
  async setLevel(value, element) {
    this.currentLevel = value;
    $('#levelGroup .btn').removeClass('active');
    if (element) $(element).addClass('active');
    const filePath = `/data/${this.studyLang}_${value}.json`;
    try {
      const response = await fetch(filePath);
      if (!response.ok) throw new Error('Network response was not ok');
      this.currentData = await response.json();
      this.currentData.forEach(item => {
        const saved = localStorage.getItem(`${this.studyLang}_${value}_${item.id}`);
        if (saved !== null) item.learned = (saved === 'true');
      });
      
      this.renderTable();
    } catch (e) {
      console.error("Error loading level:", e);
      $('#vocabBody').html('<tr><td colspan="5" class="text-center">Error loading data.</td></tr>');
    }
  }
  
  reloadCurrentLevel(value) {
    this.studyLang = value;
    const activeBtn = $('#levelGroup .btn.active');
    this.setLevel(this.currentLevel, activeBtn.length ? activeBtn[0] : null);
  }
  
  renderTable(nativeLang) {
    if(nativeLang) this.nativeLang = nativeLang;
    
    const $tbody = $('#vocabBody');
    if (!$tbody.length) return;
    $tbody.empty();
    
    this.currentData.forEach((item, index) => {
      const translation = item.translations[this.nativeLang] || "—";
      const row = `
          <tr class="${item.learned ? 'table-light opacity-50' : ''}">
              <th scope="row">${index + 1}</th>
              <td>
                  <div class="d-flex align-items-center">
                      <button class="btn btn-link btn-sm p-0 me-2 text-primary border-0" 
                        onclick="P.speak('${item.word.replace(/'/g, "\\'")}')">
                        <span class="material-symbols-outlined fs-5">volume_up</span>
                      </button>
                      <span>${item.word}</span>
                  </div>
              </td>
              <td class="text-muted small phonetic">${item.transcription}</td>
              <td>${translation}</td>
              <td class="text-center">
                  <div class="form-check form-switch d-inline-block">
                      <input class="form-check-input" type="checkbox" role="switch" 
                        onchange="P.toggleLearned(${item.id}, this.checked)"
                        id="word${item.id}" ${item.learned ? 'checked' : ''}>
                  </div>
              </td>
          </tr>`;
      $tbody.append(row);
    });
    this.updateProgress();
  }
  
  saveLearned(id, isChecked) {
    const item = this.currentData.find(i => i.id === id);
    if (item) {
        item.learned = isChecked;
        localStorage.setItem(`${this.studyLang}_${this.currentLevel}_${id}`, isChecked);
        if (this.username) {
          W.ws_send({
            statsUpdate: true,
            username: this.username,
            data: {
              id,
              learned: isChecked,
              level: this.currentLevel,
              lang: this.studyLang
            }
          });
        }
    }
  }
  
  toggleLearned(id, isChecked) {
    this.saveLearned(id, isChecked)
    this.renderTable();
  }
  
  async speak(text) {
    window.speechSynthesis.cancel();
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
    }
    
    try {
      const item = this.currentData?.find(e => e.sentence.text === text);
      
      if (item) {
        const fname = (obj) => String(obj.id).padStart(4, '0');
        const audioUrl = `/audio/${this.studyLang}/${fname(item)}.mp3`;
        const response = await fetch(audioUrl, { method: 'HEAD' });
        
        if (response.ok) {
          this.currentAudio = new Audio(audioUrl);
          await this.currentAudio.play();
          return;
        }
      }
      this.synthSpeech(text);
    } catch (error) {
      this.synthSpeech(text);
    }
  }
  
  synthSpeech(text) {
    const cleanText = this.removeStars(text);
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = this.studyLang === 'en' ? 'en-US' : 'de-DE';
    window.speechSynthesis.speak(utterance);
  }
  
  startPlay() {
    this.playQueue = this.currentData.filter(item => !item.learned);
    if (!this.playQueue.length) return this.alert("Information","All learned!");
    this.isPlaying = true;
    this.isPaused = false;
    this.currentIndex = 0;
    $('#playModal').modal('show');
    this.playNext();
  }
  
  stopPlay() {
    this.isPlaying = false;
    this.isPaused = false;
    $('#pauseIcon').text('pause');
    clearTimeout(this.playTimer);
    $('#playModal').modal('hide');
  }
  
  startTest() {
    this.testQueue = this.currentData.filter(item => !item.learned);
    if (!this.testQueue.length) return this.alert("Information","Nothing to test!");
    $('#testModal').modal('show');
    this.testNext();
  }
  
  stopTest() {
    $('#testModal').modal('hide');
  }
  
  async playNext() {
    if (!this.isPlaying || this.isPaused || this.playQueue.length === 0) return;
    const item = this.playQueue[this.currentIndex];
    
    const regex = new RegExp(`(${item.word})`, 'gi');
    $('#playSentence').html(this.highlightSentence(item.sentence.text, item.word));
    $('#playTranslation').text(item.sentence.translations[this.nativeLang]);
    $('#markLearnedBtn').removeClass('btn-outline-success').addClass('btn-outline-danger');
    
    $('#markLearnedBtn').off('click').on('click', () => {
      $('#markLearnedBtn').removeClass('btn-outline-danger').addClass('btn-outline-success');
      if (this.playTimer) clearTimeout(this.playTimer);
      item.learned = true;
      this.saveLearned(item.id,true)
      this.playQueue.splice(this.currentIndex, 1);
      this.renderTable();
      if (!this.playQueue.length) this.stopPlay() 
      else {
        if (this.currentIndex >= this.playQueue.length) this.currentIndex = 0;
        this.playNext()
      }
    });
    
    this.speak(item.sentence.text);
    if (this.playTimer) clearTimeout(this.playTimer);
    this.playTimer = setTimeout(() => {
      if (this.isPlaying && !this.isPaused) {
        this.currentIndex = (this.currentIndex + 1) % this.playQueue.length;
        this.playNext();
      }
    }, 6000);
  }
  
  togglePause() {
    this.isPaused = !this.isPaused;
    $('#pauseIcon').text(this.isPaused ? 'play_arrow' : 'pause');
    if (!this.isPaused) this.playNext();
  }
  
  removeStars(text) {
    if (!text) return "";
    return text.replace(/\*(.*?)\*/g, '$1');
  }
  
  removeArticle(word) {
    return word.replace(/^(der|die|das)\s+/i, '');
  }
  
  highlightSentence(sentence, word) {
    if (!sentence || !word) return "";
    
    const starredWords = [];
    sentence.replace(/\*(.*?)\*/g, (_, p1) => {
      if (p1) starredWords.push(p1);
      return p1;
    });
    
    sentence = this.removeStars(sentence);
    const highlightWords = new Set([this.removeArticle(word),...starredWords]);
    
    const regex = new RegExp(
      Array.from(highlightWords)
        .map(w => this.escapeRegExp(w))
        .join('|'),
      'gi'
    );
    
    return sentence.replace(regex, match =>
        `<span class="highlight-word">${match}</span>`
    );
  }
  
  escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  
  testNext() {
    if (this.testQueue.length === 0) return this.stopTest();
    this.currentTestItem = this.testQueue[Math.floor(Math.random() * this.testQueue.length)];
    const nativeLang = $('#nativeLang').val();
    const text = this.currentTestItem.sentence.text;
    $('#testSentence').html(this.highlightSentence(text, this.currentTestItem.word));
    $('#testTranslation').text(this.currentTestItem.sentence.translations[nativeLang]);
    $('#liveTranscript').text('');
    $('#recordingStatus').text('Microphone off').attr('class', 'text-muted');
    $('#testAudioBtn').off('click').on('click', () => this.speak(text));
    this.speak(text);
  }
  
  toggleRecord() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!this.recognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.onresult = (e) => {
        let text = '';
        for (let i = e.resultIndex; i < e.results.length; ++i) text += e.results[i][0].transcript;
        text = this.correctTranscript(text);
        $('#liveTranscript').text(text);
      };
    }

    if (!this.isRecording) {
      this.recognition.lang = this.studyLang === 'en' ? 'en-US' : 'de-DE';
      this.recognition.start();
      this.isRecording = true;
      $('#liveTranscript').text('');
      $('#recordingStatus').text('Listening...').attr('class', 'text-muted');
      this.updateRecordUI(true);
      $('.test-btn').prop("disabled", true);
    } else {
      this.recognition.stop();
      this.isRecording = false;
      this.updateRecordUI(false);
      setTimeout(() => this.validateSpeech(), 400);
      $('.test-btn').prop("disabled", false);
    }
  }
  
  validateSpeech() {
    const transcript = $('#liveTranscript').text();
    if (!transcript || !this.currentTestItem) return;
    
    const original = this.normalizeText(this.currentTestItem.sentence.text);
    const spoken = this.normalizeText(transcript);
    const $statusEl = $('#recordingStatus');

    if (original != spoken) return $statusEl.text("✗ Try again!").attr('class', 'text-danger fw-bold');
    
    $statusEl.text("✓ Correct!").attr('class', 'text-success fw-bold');
    this.currentTestItem.learned = true;
    this.saveLearned(this.currentTestItem.id,true);
    const indexToRemove = this.testQueue.findIndex(item => item.id === this.currentTestItem.id);
    if (indexToRemove !== -1) this.testQueue.splice(indexToRemove, 1);
    this.renderTable();
    
    if (this.testQueue.length) return setTimeout(() => this.testNext(), 1500);
    setTimeout(() => {
      this.alert("Information","Congratulations! You've mastered all words in this level.");
      this.stopTest();
    }, 500);
  }
  
  updateRecordUI(active) {
    const $btn = $('#recordBtn');
    $btn.attr('class', active ? 'btn btn-success' : 'btn btn-danger').html(active ? 'Stop recording' : 'Record');
  }
  
  updateProgress() {
    if (!this.currentData || this.currentData.length === 0) return;
    const total = this.currentData.length;
    const learnedCount = this.currentData.filter(item => item.learned).length;
    const percentage = Math.min(Math.round((learnedCount / total) * 100), learnedCount === total ? 100 : 99);
    const bar = document.getElementById('progressBar');
    const text = document.getElementById('progressPercent');
    if (bar && text) {
      bar.style.width = percentage + '%';
      bar.setAttribute('aria-valuenow', percentage);
      text.innerText = percentage + '%';
      if (percentage === 100) {
        bar.classList.replace('bg-primary', 'bg-success');
        bar.classList.remove('progress-bar-animated');
      } else {
        bar.classList.replace('bg-success', 'bg-primary');
        if (this.isPlaying) bar.classList.add('progress-bar-animated');
      }
    }
  }
  
  correctTranscript(t) {
    t = t.trim();
    if (!t) return "";
    
    if(this.studyLang == "en") {
      const map = {
        " 1 ": " one ",
        " 2 ": " two ",
        " 3 ": " three ",
        " 4 ": " four ",
        " 5 ": " five ",
        " 6 ": " six ",
        " 7 ": " seven ",
        " 8 ": " eight ",
        " 9 ": " nine ",
        " 10 ": " ten ",
        " 11 ": " eleven ",
        " 12 ": " twelve ",
        " 13 ": " thirteen ",
        " 14 ": " fourteen ",
        " 15 ": " fifteen ",
        " 16 ": " sixteen ",
        " 17 ": " seventeen ",
        " 18 ": " eighteen ",
        " 19 ": " nineteen ",
        " 20 ": " twenty ",
        " 30 ": " thirty ",
        " 40 ": " forty ",
        " 50 ": " fifty ",
        " 60 ": " sixty ",
        " 80 ": " eighty ",
        " 90 ": " ninety ",
        " 100 ": " one hundred ",
        "copy book": "copybook",
        "peak pocket": "pickpocket", 
        "best seller": "bestseller",
        "easy going": "easygoing",
        "over time" : "overtime",
        "time table" : "timetable",
        "seat belt" : "seatbelt",
        "any time": "anytime",
        "hair dryer": "hairdryer",
        "school Days": "schooldays",
        "home page": "homepage",
        "antivirus" : "anti-virus",
        "not withstanding" : "notwithstanding",
        "eBook" : "e-book",
        "-5 degrees" : "minus five degrees",
        "km away" : " kilometre away",
        "5%" : "five percent",
        "4th" : "fourth",
        "5th" : "fifth",
        "10th" : "tenth",
        "15th": "fifteenth",
        "19th" : "nineteenth",
        "20th century" : "twentieth century",
        "vice to hold the metal": "vise to hold the metal",
        "spark of debate" : "spark off debate",
        "lead is helpful": "lad is helpful",
        "live and up a party" : "liven up a party",
        "school children" :"schoolchildren",
        "does of in class" : "doze off in class",
        "not of during collection" : "nod off during lecture",
        "miss calculate" : "miscalculate",
        "skilled at serving" : "skilled at sewing",
        "room is Messi" : "room is messy",
        "water has the right to vote" : "voter has the right to vote",
        "results are holy positive" : "results are wholly positive",
        "spotted from pipe" : "spurted from pipe",
        "put steak in ground" : "put stake in ground",
        "is widely important" : "is vitally important",
        "meal you was unfamiliar" : "milieu was unfamiliar",
        "not hurdle stones" : "not hurl stones",
        "an ambitious student" : "unambitious student",
        "a nurse interesting facts" : "unearth interesting facts",
        "answered in differently" : "answered indifferently",
        "Jag is full of water" : "jug is full of water",
        "finally I didn" : "funnily I didn"
      };
      for (const [key, value] of Object.entries(map)) {
        t = t.replaceAll(key, value);
      }
    }
    
    if (this.studyLang == "de") {
      const map = {
        " 1 ": " eins ",
        " 2 ": " zwei ",
        " 3 ": " drei ",
        " 4 ": " vier ",
        " 5 ": " fünf ",
        " 6 ": " sechs ",
        " 7 ": " sieben ",
        " 8 ": " acht ",
        " 9 ": " neun ",
        " 10 ": " zehn ",
        " 11 ": " elf ",
        " 12 ": " zwölf ",
        " 13 ": " dreizehn ",
        " 14 ": " vierzehn ",
        " 15 ": " fünfzehn ",
        " 16 ": " sechzehn ",
        " 17 ": " siebzehn ",
        " 18 ": " achtzehn ",
        " 19 ": " neunzehn ",
        " 20 ": " zwanzig ",
        " 30 ": " dreißig ",
        " 40 ": " vierzig ",
        " 50 ": " fünfzig ",
        " 60 ": " sechzig ",
        " 70 ": " siebzig ",
        " 80 ": " achtzig ",
        " 90 ": " neunzig ",
        " 100 ": " hundert ",
        "an Heim": "anheim",
        "Lehrerin überlass" : "Lehrerin überlas",
        "€": "Euro",
        "da nieder": "darnieder",
        "gut geschrieben": "gutgeschrieben",
        "weiß machen": "weismachen",
        "unter blieb": "unterblieb",
        "abhanden gekommen": "abhandengekommen",
        "Stand gehalten": "standgehalten",
        "er legt einen Hirsch": "erlegt einen Hirsch",
        "lass den Brief durch": "las den Brief durch",
        "nach sitzen": "nachsitzen",
        "des Richters mit viel": "des Richters mißfiel",
        "Heim suchte das Dorf": "heimsuchte das Dorf",
        "ordentlich zu reden": "ordentlich zureden",
        "kg abgenommen": "Kilo abgenommen",
        "Dichter er dachte": "Dichter erdachte",
        "der Familie Hintern gesetzt": "der Familie hintangesetzt",
        "für tot gesagt": "für totgesagt",
        "Argumente klar da": "Argumente klar dar",
        "Leben nicht vorzudenken": "Leben nicht fortzudenken",
        "Gespräch reinreden": "Gespräch hereinreden",
        "10%": "zehn Prozent",
        "mir nach zu reden": "mir nachzureden",
        "Erfolgt seinem": "Er folgt seinem",
        "Fehler gut machen": "Fehler gutmachen",
        "zur Zeit in Deutschland": "zurzeit in Deutschland",
        "stenograf": "Stenograph",
        "zu Gesprächen worden": "zugesprechen worden",
        "wurde trocken gelegt": "wurde trockengelegt",
        "morgen nicht vor zu denken": "Morgen nicht fortzudenken",
        "Meinungen auseinander gehen": "Meinungen auseinandergehen",
        "Hund ruhig zu geredet": "Hund ruhig zugeredet",
        "politisch kalt gestellt": "politisch kaltgestellt",
        "zugute kommen wird": "zugutekommen wird",
        "Schülers nicht hinweg gehen": "Schülers nicht hinweggehen",
        "schlecht getragen": "schlecht betragen",
        "Gespräch hier reinreden": "Gespräch hereinreden",
        "Verlassen Sie die Butter": "Zerlassen Sie die Butter",
        "vermeide ihn gestern": "vermeine ihn gestern",
        "Orakel weiß sagte": "Orakel weissagte",
        "es sofort hoch gegangen": "er sofort hochgegangen",
        "bzw kurz nach acht": "beziehungsweise kurz nach acht",
        "Aufgabe aus versehen": "Aufgabe ausersehen",
        "gemüsepreise sind gleich geblieben": "Gemüsepreise sind gleichgeblieben",
        "2 m lang": "zwei Meter lang",
        "über antwortet den Gefangenen": "überantwortet den Gefangenen",
        "5 km Laufen": "fünf Kilometer laufen",
        "Diplomat wurde abgerufen": "Diplomat wurde abberufen",
        "die Datei zu schicken": "die Datei zuschicken",
        "durch stieß die Front": "durchstieß die Front",
        "Erschlug mit der Frau zu": "Er schlug mit der Frau zu",
        "wieder lieb gewinnen": "wieder liebgewinnen",
        "Zu Hause fühle": "Zuhause fühle",
        "aufmerksam zu hören": "aufmerksam zuhörten",
        "so dass er erfolgreich": "sodass er erfolgreich",
        "Erholt das Buch": "Er holt das Buch",
        "behalten wir uns mit Kerzen": "behalfen wir uns mit Kerzen",
        "Hier ist man gut": "Hier isst man gut",
        "ließ sich breit schlagen": "ließ sich breitschlagen",
        "Gemeindevorstand wie der rief": "Gemeindevorstand widerrief",
        "Internet Zugang": "Internetzugang",
        "Über schlafe die Sache": "Überschlafe die Sache",
        "Radio an drehen": "Radio andrehen",
        "Angebot näher treten": "Angebot nähertreten"
      };

      for (const [key, value] of Object.entries(map)) {
        t = t.replaceAll(key, value);
      }
    }
    
    var x = this.currentTestItem.sentence.text;
    let lastX = x.trim().slice(-1);
    lastX = /[.!?]/.test(lastX) ? lastX : "";
    
    t = t.replace(/[.!?]$/, "");
    return t.charAt(0).toUpperCase() + t.slice(1) + lastX;
  }
  
  normalizeText(text) {
    return text
      .toLowerCase()
      .replace(/[-–—]/g, " ")
      .replace(/[.,\/#!$%\^&\*;:{}=\_`~()\?]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  
  resetProgress() {
    this.alert("Reset all my progress","Are you sure? This will delete all your learned words and progress across all languages.",() => {
      localStorage.clear();
      this.currentData.forEach(item => item.learned = false);
      this.renderTable();
      if(this.username) W.ws_send({ reset: true, username: this.username });
    });
  }
  
  copyCrypto(name, address) {
    navigator.clipboard.writeText(address).then(() => {
      this.alert("Support the project",`${name} address copied to clipboard! Thank you for your support`)
    }).catch(err => {
      console.error('Could not copy text: ', err);
      prompt(`Copy ${name} address:`, address);
    });
  }
  
  alert(title, message, ok) {
    const $modal = $('#alert');
    const $cancelBtn = $('#btnCancel');
    $cancelBtn.toggle(!!ok); // показываем или скрываем
    const $okBtn = $('#btnOk');
    $('#alert_title').html(title);
    $('#alert_message').html(message);
    $modal.modal('show'); // короче, без [0]
    $cancelBtn.off('click').on('click', () => $modal.modal('hide'));
    $okBtn.off('click').on('click', () => {
      $modal.modal('hide');
      if (ok) ok();
    });
  }
  
  toggleAuthForm(formType, event) {
    event?.preventDefault();
    
    const $loginForm = $('#loginForm');
    const $signInForm = $('#signInForm');
    const $modalTitle = $('#authModalLabel');
    const $authSubmit = $('#authSubmit');
    
    if (formType === 'login') {
      $signInForm.addClass('d-none');
      $loginForm.removeClass('d-none');
      $modalTitle.text('Login');
      $authSubmit.attr('form', 'loginForm').text('Login');
    } else {
      $loginForm.addClass('d-none');
      $signInForm.removeClass('d-none');
      $modalTitle.text('Sign in');
      $authSubmit.attr('form', 'signInForm').text('Sign in');
    }
  }
  
  AuthForm(action, event) {
    event?.preventDefault();
    
    const $loginForm = $('#loginForm');
    const $signInForm = $('#signInForm');
    const $modal = $('#authModal');
    
    const activeForm = $loginForm.hasClass('d-none') ? $signInForm : $loginForm;
    const formType = $loginForm.hasClass('d-none') ? 'Sign in' : 'Login';
    
    if (action === 'Cancel') {
      activeForm[0].reset();
      $modal.modal('hide');
      return;
    }
    
    if (action === 'OK') {
      const formData = {};
      activeForm.find('input').each(function() {
        formData[this.id] = $(this).val();
      });
      
      if (formType === 'Login') {
        P.login(formData.loginUsername, formData.loginPassword);
      } else {
        P.signIn(
          formData.signInUsername,
          formData.signInPassword,
          formData.signInConfirm
        );
      }
      
      $modal.modal('hide'); // скрываем модалку
      activeForm[0].reset();
    }
  }
  
  md5(d){
    function M(d){for(var _,m="0123456789ABCDEF",f="",r=0;r<d.length;r++)_=d.charCodeAt(r),f+=m.charAt(_>>>4&15)+m.charAt(15&_);return f}function X(d){for(var _=Array(d.length>>2),m=0;m<_.length;m++)_[m]=0;for(m=0;m<8*d.length;m+=8)_[m>>5]|=(255&d.charCodeAt(m/8))<<m%32;return _}function V(d){for(var _="",m=0;m<32*d.length;m+=8)_+=String.fromCharCode(d[m>>5]>>>m%32&255);return _}function Y(d,_){d[_>>5]|=128<<_%32,d[14+(_+64>>>9<<4)]=_;for(var m=1732584193,f=-271733879,r=-1732584194,i=271733878,n=0;n<d.length;n+=16){var h=m,t=f,g=r,e=i;f=md5_ii(f=md5_ii(f=md5_ii(f=md5_ii(f=md5_hh(f=md5_hh(f=md5_hh(f=md5_hh(f=md5_gg(f=md5_gg(f=md5_gg(f=md5_gg(f=md5_ff(f=md5_ff(f=md5_ff(f=md5_ff(f,r=md5_ff(r,i=md5_ff(i,m=md5_ff(m,f,r,i,d[n+0],7,-680876936),f,r,d[n+1],12,-389564586),m,f,d[n+2],17,606105819),i,m,d[n+3],22,-1044525330),r=md5_ff(r,i=md5_ff(i,m=md5_ff(m,f,r,i,d[n+4],7,-176418897),f,r,d[n+5],12,1200080426),m,f,d[n+6],17,-1473231341),i,m,d[n+7],22,-45705983),r=md5_ff(r,i=md5_ff(i,m=md5_ff(m,f,r,i,d[n+8],7,1770035416),f,r,d[n+9],12,-1958414417),m,f,d[n+10],17,-42063),i,m,d[n+11],22,-1990404162),r=md5_ff(r,i=md5_ff(i,m=md5_ff(m,f,r,i,d[n+12],7,1804603682),f,r,d[n+13],12,-40341101),m,f,d[n+14],17,-1502002290),i,m,d[n+15],22,1236535329),r=md5_gg(r,i=md5_gg(i,m=md5_gg(m,f,r,i,d[n+1],5,-165796510),f,r,d[n+6],9,-1069501632),m,f,d[n+11],14,643717713),i,m,d[n+0],20,-373897302),r=md5_gg(r,i=md5_gg(i,m=md5_gg(m,f,r,i,d[n+5],5,-701558691),f,r,d[n+10],9,38016083),m,f,d[n+15],14,-660478335),i,m,d[n+4],20,-405537848),r=md5_gg(r,i=md5_gg(i,m=md5_gg(m,f,r,i,d[n+9],5,568446438),f,r,d[n+14],9,-1019803690),m,f,d[n+3],14,-187363961),i,m,d[n+8],20,1163531501),r=md5_gg(r,i=md5_gg(i,m=md5_gg(m,f,r,i,d[n+13],5,-1444681467),f,r,d[n+2],9,-51403784),m,f,d[n+7],14,1735328473),i,m,d[n+12],20,-1926607734),r=md5_hh(r,i=md5_hh(i,m=md5_hh(m,f,r,i,d[n+5],4,-378558),f,r,d[n+8],11,-2022574463),m,f,d[n+11],16,1839030562),i,m,d[n+14],23,-35309556),r=md5_hh(r,i=md5_hh(i,m=md5_hh(m,f,r,i,d[n+1],4,-1530992060),f,r,d[n+4],11,1272893353),m,f,d[n+7],16,-155497632),i,m,d[n+10],23,-1094730640),r=md5_hh(r,i=md5_hh(i,m=md5_hh(m,f,r,i,d[n+13],4,681279174),f,r,d[n+0],11,-358537222),m,f,d[n+3],16,-722521979),i,m,d[n+6],23,76029189),r=md5_hh(r,i=md5_hh(i,m=md5_hh(m,f,r,i,d[n+9],4,-640364487),f,r,d[n+12],11,-421815835),m,f,d[n+15],16,530742520),i,m,d[n+2],23,-995338651),r=md5_ii(r,i=md5_ii(i,m=md5_ii(m,f,r,i,d[n+0],6,-198630844),f,r,d[n+7],10,1126891415),m,f,d[n+14],15,-1416354905),i,m,d[n+5],21,-57434055),r=md5_ii(r,i=md5_ii(i,m=md5_ii(m,f,r,i,d[n+12],6,1700485571),f,r,d[n+3],10,-1894986606),m,f,d[n+10],15,-1051523),i,m,d[n+1],21,-2054922799),r=md5_ii(r,i=md5_ii(i,m=md5_ii(m,f,r,i,d[n+8],6,1873313359),f,r,d[n+15],10,-30611744),m,f,d[n+6],15,-1560198380),i,m,d[n+13],21,1309151649),r=md5_ii(r,i=md5_ii(i,m=md5_ii(m,f,r,i,d[n+4],6,-145523070),f,r,d[n+11],10,-1120210379),m,f,d[n+2],15,718787259),i,m,d[n+9],21,-343485551),m=safe_add(m,h),f=safe_add(f,t),r=safe_add(r,g),i=safe_add(i,e)}return Array(m,f,r,i)}function md5_cmn(d,_,m,f,r,i){return safe_add(bit_rol(safe_add(safe_add(_,d),safe_add(f,i)),r),m)}function md5_ff(d,_,m,f,r,i,n){return md5_cmn(_&m|~_&f,d,_,r,i,n)}function md5_gg(d,_,m,f,r,i,n){return md5_cmn(_&f|m&~f,d,_,r,i,n)}function md5_hh(d,_,m,f,r,i,n){return md5_cmn(_^m^f,d,_,r,i,n)}function md5_ii(d,_,m,f,r,i,n){return md5_cmn(m^(_|~f),d,_,r,i,n)}function safe_add(d,_){var m=(65535&d)+(65535&_);return(d>>16)+(_>>16)+(m>>16)<<16|65535&m}function bit_rol(d,_){return d<<_|d>>>32-_};var r = M(V(Y(X(d),8*d.length)));return r.toLowerCase()
  }
  
  login(user, password) {
    if (!user) return this.alert('Login Error', 'Username cannot be empty.');
    if (!password) return this.alert('Login Error', 'Password cannot be empty.');
    const md5 = this.md5(password);

    W.ws_send({ login: user, md5 });
  }
  
  signIn(user, password, c_password) {
    if (!user) return this.alert('Sign In Error', 'Username cannot be empty.');
    if (!/^[A-Za-z]+$/.test(user)) return this.alert('Login Error', 'Username can contain only English letters.');
    if (!password) return this.alert('Sign In Error', 'Password cannot be empty.');
    if (password !== c_password) return this.alert('Sign In Error', 'Passwords do not match.');
    const md5 = this.md5(password);
    W.ws_send({ signin: user, md5 });
  }
  
  updateAuthButtonState() {
    $('#authBtn').prop('disabled', !this.isConnected);
  }
  
  updateAuthButton(username) {
    this.username = username;
    const $btn = $('#authBtn');
    $btn.removeClass('btn-warning')
      .addClass('btn-success')
      .html(`<span class="material-symbols-outlined me-1 fs-6">person</span>${username}`)
      .removeAttr('data-bs-toggle')
      .removeAttr('data-bs-target');
  
    W.ws_send({ statsLoad: true, username: this.username });
  }
}

P = new page();

window.onload = () => {
  P.nativeLang = document.getElementById('nativeLang').value;
  const firstBtn = document.querySelector('#levelGroup .btn.active');
  P.setLevel(1000, firstBtn);
};

class my_websocket {
  constructor() {
    this.init()
  }
  
  init() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    this.ws = new WebSocket(`${protocol}//${host}/`);

    this.ws.onopen = () => { this.ws_send({ ping: 1 }) };
    this.ws.onclose = () => { console.log("Connection is closed...") };

    this.ws.onmessage = e => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch (err) {
        return P.alert('Error', 'Received invalid JSON from server.');
      }

      if ('login' in msg) return this.login(msg);
      if ('signin' in msg) return this.signin(msg);
      if ('resetDone' in msg) return this.resetDone(msg);
      if (msg.statsLoad) return this.statsLoad(msg);
      if (msg.pong) {
        P.isConnected = true;
        P.updateAuthButtonState();
        setTimeout(() => {
          P.isConnected = false;
          P.updateAuthButtonState();
          this.ws_send({ ping: 1 })
        }, 10000);
      }
    }
  }
  
  ws_send(data) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(data));
  }
  
  decodeIds(str) {
    if (!str) return [];
    const result = [];
    const parts = str.split(',');
    for (const part of parts) {
      if (part.includes('-')) {
        const [a,b] = part.split('-').map(Number);
        for (let i = a; i <= b; i++) result.push(i);
      } else {
        result.push(Number(part));
      }
    }
    return result;
  }

  login(msg) {
    if (msg.login) {
      P.alert('Login Success', msg.message);
      P.updateAuthButton(msg.username)
    } else {
      P.alert('Login Error', msg.error || 'Login failed.');
    }
  }

  signin(msg) {
    if (msg.signin) {
      P.alert('Sign In Success', msg.message);
      P.updateAuthButton(msg.username)
    } else {
      P.alert('Sign In Error', msg.error || 'Sign in failed.');
    }
  }
  
  resetDone(msg) {
    if (msg.resetDone) P.alert('Progress Reset', msg.message);
    else P.alert('Error', msg.message);
  }
  
  statsLoad(msg) {
    const data = msg.data;
    
    for (const lang in data) {
      for (const level in data[lang]) {
        const compact = data[lang][level] || '';
        const ids = this.decodeIds(compact);
  
        ids.forEach(id => {
          localStorage.setItem(`${lang}_${level}_${id}`, true);
  
          if (lang === P.studyLang && level === P.currentLevel.toString()) {
            const item = P.currentData.find(i => i.id === id);
            if (item) item.learned = true;
          }
        });
      }
    }
    
    P.renderTable();
  }
}

var W = new my_websocket();