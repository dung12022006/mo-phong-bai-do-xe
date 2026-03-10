/* ============================================
   Smart Parking System - Simulation Logic
   ============================================ */

// ============ STATE ============
const TOTAL_SLOTS = 6;
const GAS_THRESHOLD = 500;
const TEMP_THRESHOLD = 50;

const STATE = {
    IDLE: 'IDLE',
    WAITING_CARD: 'CHỜ QUẸT THẺ',
    BARRIER_OPENING: 'MỞ RÀO',
    WAITING_PASS: 'CHỜ XE QUA',
    BARRIER_CLOSING: 'ĐÓNG RÀO',
    ACCESS_DENIED: 'TỪ CHỐI',
    PARKING_FULL: 'BÃI ĐẦY',
    EMERGENCY: 'KHẨN CẤP'
};

let systemState = {
    entryState: STATE.IDLE,
    exitState: STATE.IDLE,
    counter: 0,
    available: TOTAL_SLOTS,
    slots: [false, false, false, false, false, false], // false = available
    isEmergency: false,
    buzzerActive: false,
    gasValue: 120,
    tempValue: 28,
    buzzerInterval: null,
};

// RFID card database (simulation)
const validCards = ['A1B2C3D4', 'E5F6G7H8', '12345678', 'ABCDEF01'];

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
    updateAllDisplays();
    addLog('info', '[INIT] STM32 khởi tạo: GPIO, Timer, SPI, I2C, ADC, UART');
    addLog('info', '[INIT] Rào chắn đóng | Counter = 0 | LED sẵn sàng');
    addLog('success', '[SYSTEM] Hệ thống chuyển sang trạng thái IDLE (chờ xe)');

    // Simulate periodic ultrasonic readings
    setInterval(() => {
        if (!systemState.isEmergency) {
            const dist = Math.floor(80 + Math.random() * 150);
            document.getElementById('ultrasonicValue').textContent = dist;
        }
    }, 3000);

    // Simulate slight temperature fluctuation
    setInterval(() => {
        if (!systemState.isEmergency) {
            const currentTemp = parseInt(document.getElementById('tempSlider').value);
            const fluctuation = (Math.random() - 0.5) * 2;
            const newTemp = Math.max(0, Math.min(100, currentTemp + fluctuation));
            // Don't update slider, just the display slightly
        }
    }, 5000);
});

// ============ ENTRY GATE LOGIC ============

function carArrive(gate) {
    if (systemState.isEmergency) {
        addLog('error', '[BLOCKED] Hệ thống đang ở chế độ KHẨN CẤP - không xử lý');
        return;
    }

    if (gate === 'entry') {
        if (systemState.entryState !== STATE.IDLE) {
            addLog('warning', '[ENTRY] Đang xử lý xe khác, vui lòng chờ');
            return;
        }

        // IR Sensor 1 detects car
        activateSensor('irSensor1', 'ir1Status', 'ir1Led', 'Phát hiện xe!');
        addLog('info', '[IR1] Cảm biến hồng ngoại 1 - Phát hiện xe trước cổng vào');

        // Check if parking is full
        if (systemState.available <= 0) {
            systemState.entryState = STATE.PARKING_FULL;
            updateBoardState(STATE.PARKING_FULL);
            updateLCD('  Parking System  ', '    PARKING FULL   ', '   No Space Left   ', '  Please Wait...  ');
            document.getElementById('lcdScreen').className = 'lcd-screen warning';
            document.getElementById('entryRedLed').classList.add('on');
            addLog('warning', '[SYSTEM] Bãi xe FULL - Không thể vào');
            addLog('warning', '[LCD] Hiển thị: "Parking Full"');

            // Reset after 3 seconds
            setTimeout(() => {
                systemState.entryState = STATE.IDLE;
                resetEntryGate();
                addLog('info', '[SYSTEM] Quay về trạng thái IDLE');
            }, 3000);
            return;
        }

        // Change state to waiting for card
        systemState.entryState = STATE.WAITING_CARD;
        updateBoardState(STATE.WAITING_CARD);
        updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', ' Please Scan Card ');
        document.getElementById('rfidStatus').textContent = 'Chờ quét thẻ...';
        document.getElementById('rfidLed').style.background = '#a855f7';
        document.getElementById('rfidLed').style.boxShadow = '0 0 10px #a855f7';
        addLog('rfid', '[RFID] Đang chờ quét thẻ RFID...');

        // Enable card buttons
        document.getElementById('btnValidCard').disabled = false;
        document.getElementById('btnInvalidCard').disabled = false;
        document.getElementById('btnCarArrive').disabled = true;

    } else if (gate === 'exit') {
        if (systemState.exitState !== STATE.IDLE) {
            addLog('warning', '[EXIT] Đang xử lý xe khác, vui lòng chờ');
            return;
        }

        if (systemState.counter <= 0) {
            addLog('warning', '[EXIT] Không có xe trong bãi');
            return;
        }

        // IR Sensor 3 detects car
        activateSensor('irSensor3', 'ir3Status', 'ir3Led', 'Phát hiện xe!');
        addLog('info', '[IR3] Cảm biến hồng ngoại 3 - Phát hiện xe trước cổng ra');

        systemState.exitState = STATE.WAITING_CARD;
        updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '   EXIT GATE      ', ' Please Scan Card ');
        document.getElementById('rfidStatusExit').textContent = 'Chờ quét thẻ...';
        document.getElementById('rfidLedExit').style.background = '#a855f7';
        document.getElementById('rfidLedExit').style.boxShadow = '0 0 10px #a855f7';
        addLog('rfid', '[RFID-EXIT] Đang chờ quét thẻ ra...');

        document.getElementById('btnExitValidCard').disabled = false;
        document.getElementById('btnCarExit').disabled = true;
    }
}

function scanCard(isValid) {
    if (systemState.entryState !== STATE.WAITING_CARD) return;

    const rfidReader = document.getElementById('rfidReader');
    rfidReader.classList.add('scanning');
    setTimeout(() => rfidReader.classList.remove('scanning'), 500);

    const uid = isValid ? validCards[Math.floor(Math.random() * validCards.length)] : 'XX' + Math.random().toString(16).substr(2, 6).toUpperCase();
    addLog('rfid', `[RFID] Đọc UID: ${uid}`);

    if (isValid) {
        // Valid card
        addLog('success', `[AUTH] Thẻ ${uid} - HỢP LỆ ✓`);
        
        // Green LED on
        document.getElementById('entryGreenLed').classList.add('on');
        document.getElementById('entryRedLed').classList.remove('on');
        
        // LCD shows Access Granted
        updateLCD('  Parking System  ', '  Access Granted  ', `  UID: ${uid}  `, '   Welcome!       ');
        document.getElementById('lcdScreen').className = 'lcd-screen';
        addLog('info', '[LCD] Hiển thị: "Access Granted"');

        // RFID LED green
        document.getElementById('rfidStatus').textContent = 'Thẻ hợp lệ ✓';
        document.getElementById('rfidLed').style.background = '#00ff88';
        document.getElementById('rfidLed').style.boxShadow = '0 0 10px #00ff88';

        // Open barrier
        systemState.entryState = STATE.BARRIER_OPENING;
        updateBoardState(STATE.BARRIER_OPENING);
        addLog('info', '[SERVO] Mở rào chắn - PWM signal sent');

        setTimeout(() => {
            document.getElementById('entryBarrierArm').classList.add('open');
            addLog('success', '[SERVO] Rào chắn đã mở hoàn toàn (90°)');
            
            systemState.entryState = STATE.WAITING_PASS;
            updateBoardState(STATE.WAITING_PASS);
            addLog('info', '[SYSTEM] Chờ xe đi qua rào...');

            // Enable pass button
            document.getElementById('btnCarPass').disabled = false;
            document.getElementById('btnValidCard').disabled = true;
            document.getElementById('btnInvalidCard').disabled = true;

            // Auto-close timeout after 10s
            startBarrierTimeout('entry');
        }, 800);

    } else {
        // Invalid card
        addLog('error', `[AUTH] Thẻ ${uid} - KHÔNG HỢP LỆ ✗`);
        
        // Red LED on
        document.getElementById('entryRedLed').classList.add('on');
        document.getElementById('entryGreenLed').classList.remove('on');

        // LCD shows Access Denied
        updateLCD('  Parking System  ', '  Access Denied!  ', `  UID: ${uid}  `, ' Invalid Card!    ');
        document.getElementById('lcdScreen').className = 'lcd-screen warning';
        addLog('warning', '[LCD] Hiển thị: "Access Denied"');

        // RFID LED red
        document.getElementById('rfidStatus').textContent = 'Thẻ không hợp lệ ✗';
        document.getElementById('rfidLed').style.background = '#ff4757';
        document.getElementById('rfidLed').style.boxShadow = '0 0 10px #ff4757';

        systemState.entryState = STATE.ACCESS_DENIED;
        updateBoardState(STATE.ACCESS_DENIED);

        // Brief buzzer
        activateBuzzer(1000);

        // Reset after 3 seconds
        setTimeout(() => {
            systemState.entryState = STATE.IDLE;
            resetEntryGate();
            updateBoardState(STATE.IDLE);
            addLog('info', '[SYSTEM] Quay về trạng thái IDLE');
        }, 3000);
    }
}

function scanCardExit() {
    if (systemState.exitState !== STATE.WAITING_CARD) return;

    const rfidReader = document.getElementById('rfidReaderExit');
    rfidReader.classList.add('scanning');
    setTimeout(() => rfidReader.classList.remove('scanning'), 500);

    const uid = validCards[Math.floor(Math.random() * validCards.length)];
    addLog('rfid', `[RFID-EXIT] Đọc UID: ${uid}`);
    addLog('success', `[AUTH-EXIT] Thẻ ${uid} - HỢP LỆ ✓`);

    // Green LED
    document.getElementById('exitGreenLed').classList.add('on');
    document.getElementById('exitRedLed').classList.remove('on');

    // RFID
    document.getElementById('rfidStatusExit').textContent = 'Thẻ hợp lệ ✓';
    document.getElementById('rfidLedExit').style.background = '#00ff88';
    document.getElementById('rfidLedExit').style.boxShadow = '0 0 10px #00ff88';

    updateLCD('  Parking System  ', '  Exit Approved   ', `  UID: ${uid}  `, '   Goodbye!       ');
    addLog('info', '[LCD] Hiển thị: "Exit Approved"');

    // Open exit barrier
    systemState.exitState = STATE.BARRIER_OPENING;
    addLog('info', '[SERVO-EXIT] Mở rào chắn cổng ra');

    setTimeout(() => {
        document.getElementById('exitBarrierArm').classList.add('open');
        addLog('success', '[SERVO-EXIT] Rào chắn cổng ra đã mở');
        
        systemState.exitState = STATE.WAITING_PASS;
        document.getElementById('btnCarPassExit').disabled = false;
        document.getElementById('btnExitValidCard').disabled = true;
        addLog('info', '[SYSTEM] Chờ xe đi qua cổng ra...');

        startBarrierTimeout('exit');
    }, 800);
}

function carPassThrough(gate) {
    if (gate === 'entry') {
        if (systemState.entryState !== STATE.WAITING_PASS) return;

        clearBarrierTimeout('entry');

        // IR Sensor 2 detects car passed
        activateSensor('irSensor2', 'ir2Status', 'ir2Led', 'Xe đã đi qua!');
        addLog('info', '[IR2] Cảm biến hồng ngoại 2 - Xe đã đi qua barrier');

        // Update counter
        systemState.counter++;
        systemState.available = TOTAL_SLOTS - systemState.counter;
        
        // Auto-occupy first available slot
        let slotAssigned = -1;
        for (let i = 0; i < TOTAL_SLOTS; i++) {
            if (!systemState.slots[i]) {
                systemState.slots[i] = true;
                slotAssigned = i + 1;
                break;
            }
        }

        addLog('success', `[COUNTER] Counter: ${systemState.counter} | Available: ${systemState.available}`);
        if (slotAssigned > 0) {
            addLog('info', `[SLOT] Xe đỗ vào slot S${slotAssigned}`);
        }
        addLog('info', '[LCD] Cập nhật LCD');

        updateAllDisplays();

        // Close barrier
        systemState.entryState = STATE.BARRIER_CLOSING;
        updateBoardState(STATE.BARRIER_CLOSING);
        addLog('info', '[SERVO] Đóng rào chắn...');

        setTimeout(() => {
            document.getElementById('entryBarrierArm').classList.remove('open');
            addLog('success', '[SERVO] Rào chắn đã đóng');

            setTimeout(() => {
                systemState.entryState = STATE.IDLE;
                resetEntryGate();
                updateBoardState(STATE.IDLE);
                updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
                document.getElementById('lcdScreen').className = 'lcd-screen';
                addLog('success', '[SYSTEM] Quay về trạng thái IDLE');
            }, 500);
        }, 800);

        document.getElementById('btnCarPass').disabled = true;

    } else if (gate === 'exit') {
        if (systemState.exitState !== STATE.WAITING_PASS) return;

        clearBarrierTimeout('exit');

        // IR Sensor 4 detects car passed
        activateSensor('irSensor4', 'ir4Status', 'ir4Led', 'Xe đã đi qua!');
        addLog('info', '[IR4] Cảm biến hồng ngoại 4 - Xe đã ra khỏi barrier');

        // Update counter
        systemState.counter = Math.max(0, systemState.counter - 1);
        systemState.available = TOTAL_SLOTS - systemState.counter;

        // Free last occupied slot
        let slotFreed = -1;
        for (let i = TOTAL_SLOTS - 1; i >= 0; i--) {
            if (systemState.slots[i]) {
                systemState.slots[i] = false;
                slotFreed = i + 1;
                break;
            }
        }

        addLog('success', `[COUNTER] Counter: ${systemState.counter} | Available: ${systemState.available}`);
        if (slotFreed > 0) {
            addLog('info', `[SLOT] Xe rời slot S${slotFreed}`);
        }
        addLog('info', '[LCD] Cập nhật LCD');

        updateAllDisplays();

        // Close exit barrier
        systemState.exitState = STATE.BARRIER_CLOSING;
        addLog('info', '[SERVO-EXIT] Đóng rào chắn cổng ra...');

        setTimeout(() => {
            document.getElementById('exitBarrierArm').classList.remove('open');
            addLog('success', '[SERVO-EXIT] Rào chắn cổng ra đã đóng');

            setTimeout(() => {
                systemState.exitState = STATE.IDLE;
                resetExitGate();
                updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
                document.getElementById('lcdScreen').className = 'lcd-screen';
                addLog('success', '[SYSTEM] Quay về trạng thái IDLE');
            }, 500);
        }, 800);

        document.getElementById('btnCarPassExit').disabled = true;
    }
}

// ============ SLOT MANAGEMENT ============
function toggleSlot(slotNum) {
    if (systemState.isEmergency) return;

    const index = slotNum - 1;
    systemState.slots[index] = !systemState.slots[index];

    if (systemState.slots[index]) {
        // Car parked
        systemState.counter = Math.min(TOTAL_SLOTS, systemState.counter + 1);
        addLog('info', `[IR-SLOT] Cảm biến slot S${slotNum} - Phát hiện xe đỗ`);
        addLog('info', `[LED] Slot S${slotNum}: LED đỏ bật`);
    } else {
        // Car left
        systemState.counter = Math.max(0, systemState.counter - 1);
        addLog('info', `[IR-SLOT] Cảm biến slot S${slotNum} - Không phát hiện xe`);
        addLog('info', `[LED] Slot S${slotNum}: LED xanh bật`);
    }

    systemState.available = TOTAL_SLOTS - systemState.counter;
    updateAllDisplays();

    if (systemState.available === 0) {
        addLog('warning', '[SYSTEM] Available = 0 → Kích hoạt trạng thái FULL');
    }
}

// ============ SAFETY MONITORING ============
function updateGas(value) {
    systemState.gasValue = parseInt(value);
    const gasDisplay = document.getElementById('gasValue');
    const gasBar = document.getElementById('gasBar');
    const gasCard = document.getElementById('gasCard');
    
    gasDisplay.textContent = value;
    gasBar.style.width = (value / 10) + '%';
    
    if (value >= GAS_THRESHOLD) {
        gasBar.classList.add('danger');
        gasCard.classList.add('danger');
        addLog('error', `[MQ-2] ⚠️ CẢNH BÁO KHÍ GAS! Giá trị ADC: ${value} ppm (Ngưỡng: ${GAS_THRESHOLD})`);
        addLog('error', '[BUZZER] Kích hoạt buzzer cảnh báo');
        addLog('warning', '[LCD] Hiển thị: "Gas Warning"');
        
        updateLCD('  !! WARNING !!   ', '   Gas Detected!  ', `  Level: ${padNumber(value)} ppm `, '  Evacuate Now!   ');
        document.getElementById('lcdScreen').className = 'lcd-screen warning';
        
        activateBuzzer(3000);

        // Can trigger emergency if very high
        if (value >= 800 && !systemState.isEmergency) {
            addLog('error', '[SYSTEM] Gas cực cao → Có thể mở rào để thoát hiểm');
        }
    } else {
        gasBar.classList.remove('danger');
        gasCard.classList.remove('danger');
        gasCard.classList.remove('warning');
        
        if (systemState.entryState === STATE.IDLE && systemState.exitState === STATE.IDLE && !systemState.isEmergency) {
            updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
            document.getElementById('lcdScreen').className = 'lcd-screen';
        }
    }
}

function updateTemp(value) {
    systemState.tempValue = parseInt(value);
    const tempDisplay = document.getElementById('tempValue');
    const tempBar = document.getElementById('tempBar');
    const tempCard = document.getElementById('tempCard');
    
    tempDisplay.textContent = value;
    tempBar.style.width = value + '%';
    
    if (value >= TEMP_THRESHOLD) {
        tempBar.classList.add('danger');
        tempCard.classList.add('warning');
        addLog('error', `[DHT22] ⚠️ CẢNH BÁO NHIỆT ĐỘ CAO! ${value}°C (Ngưỡng: ${TEMP_THRESHOLD}°C)`);
        addLog('warning', '[LOG] Ghi log sự kiện nhiệt độ cao');
        
        if (systemState.entryState === STATE.IDLE && systemState.exitState === STATE.IDLE && !systemState.isEmergency) {
            updateLCD('  !! WARNING !!   ', '  High Temperature', `   Temp: ${padNumber(value)} °C   `, '  Check System!   ');
            document.getElementById('lcdScreen').className = 'lcd-screen warning';
        }
        
        activateBuzzer(2000);
    } else {
        tempBar.classList.remove('danger');
        tempCard.classList.remove('warning');
        
        if (systemState.entryState === STATE.IDLE && systemState.exitState === STATE.IDLE && !systemState.isEmergency) {
            updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
            document.getElementById('lcdScreen').className = 'lcd-screen';
        }
    }
}

function triggerVibration() {
    if (systemState.isEmergency) return;

    const vibCard = document.getElementById('vibrationCard');
    const vibValue = document.getElementById('vibrationValue');
    
    vibCard.classList.add('danger');
    vibValue.textContent = '⚠️ RUNG MẠNH!';
    vibValue.style.color = '#ff4757';
    
    // Shake animation
    document.querySelector('.parking-lot-panel').style.animation = 'shake 0.5s ease-in-out 3';
    
    addLog('error', '[SW-420] ⚠️ PHÁT HIỆN RUNG ĐỘNG MẠNH!');
    addLog('error', '[BUZZER] Còi báo động kích hoạt');
    addLog('error', '[SYSTEM] Chuyển sang chế độ KHẨN CẤP');
    
    activateBuzzer(5000);

    setTimeout(() => {
        document.querySelector('.parking-lot-panel').style.animation = '';
    }, 1500);

    // Auto-trigger emergency
    setTimeout(() => {
        if (!systemState.isEmergency) {
            toggleEmergency();
        }
    }, 1000);
}

// ============ EMERGENCY MODE ============
function toggleEmergency() {
    if (systemState.isEmergency) return;
    
    systemState.isEmergency = true;

    // Visual
    document.body.classList.add('emergency-mode');
    const statusEl = document.getElementById('systemStatus');
    statusEl.className = 'system-status emergency';
    statusEl.querySelector('span:last-child').textContent = 'EMERGENCY';

    // LCD
    updateLCD('  !!  EMERGENCY  !!', '   ALL BARRIERS   ', '     OPENED       ', '  EVACUATE NOW!   ');
    document.getElementById('lcdScreen').className = 'lcd-screen emergency';

    // Board state
    updateBoardState(STATE.EMERGENCY);

    // Open all barriers
    document.getElementById('entryBarrierArm').classList.add('open');
    document.getElementById('exitBarrierArm').classList.add('open');

    // Continuous buzzer
    const buzzerEl = document.getElementById('buzzer');
    const buzzerLabel = document.getElementById('buzzerLabel');
    buzzerEl.classList.add('active');
    buzzerLabel.textContent = 'Buzzer: BẬT (liên tục)';
    buzzerLabel.style.color = '#ff4757';

    // Disable all gate controls
    document.querySelectorAll('.gate-controls .btn').forEach(btn => btn.disabled = true);

    // Emergency button
    document.getElementById('btnEmergency').classList.add('active');
    document.getElementById('btnEmergency').disabled = true;
    document.getElementById('btnReset').style.display = 'flex';

    addLog('error', '🚨 [EMERGENCY] CHẾ ĐỘ KHẨN CẤP KÍCH HOẠT!');
    addLog('error', '[BARRIER] Tất cả rào chắn đã MỞ');
    addLog('error', '[BUZZER] Buzzer hoạt động liên tục');
    addLog('error', '[SYSTEM] Hệ thống NGỪNG nhận thẻ');
    addLog('error', '[LCD] Hiển thị cảnh báo khẩn cấp');
    addLog('warning', '[INFO] Chỉ khi RESET hệ thống mới quay lại bình thường');
}

function resetSystem() {
    addLog('info', '🔄 [RESET] Đang reset hệ thống...');

    systemState.isEmergency = false;
    systemState.entryState = STATE.IDLE;
    systemState.exitState = STATE.IDLE;

    // Visual
    document.body.classList.remove('emergency-mode');
    const statusEl = document.getElementById('systemStatus');
    statusEl.className = 'system-status';
    statusEl.querySelector('span:last-child').textContent = 'ONLINE';

    // Close barriers
    document.getElementById('entryBarrierArm').classList.remove('open');
    document.getElementById('exitBarrierArm').classList.remove('open');

    // Buzzer off
    deactivateBuzzer();

    // LCD
    updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
    document.getElementById('lcdScreen').className = 'lcd-screen';

    // Board
    updateBoardState(STATE.IDLE);

    // Reset gates
    resetEntryGate();
    resetExitGate();

    // Enable gate controls
    document.getElementById('btnCarArrive').disabled = false;
    document.getElementById('btnCarExit').disabled = false;

    // Buttons
    document.getElementById('btnEmergency').classList.remove('active');
    document.getElementById('btnEmergency').disabled = false;
    document.getElementById('btnReset').style.display = 'none';

    // Vibration card
    document.getElementById('vibrationCard').classList.remove('danger');
    document.getElementById('vibrationValue').textContent = 'Bình thường';
    document.getElementById('vibrationValue').style.color = '';

    // Reset gas & temp cards
    document.getElementById('gasCard').classList.remove('danger', 'warning');
    document.getElementById('tempCard').classList.remove('danger', 'warning');
    document.getElementById('gasSlider').value = 120;
    document.getElementById('tempSlider').value = 28;
    updateGas(120);
    updateTemp(28);

    addLog('success', '✅ [RESET] Hệ thống đã reset thành công');
    addLog('success', '[SYSTEM] Quay về trạng thái IDLE - Hoạt động bình thường');
}

// ============ HELPER FUNCTIONS ============

function updateLCD(line1, line2, line3, line4) {
    document.getElementById('lcdLine1').textContent = line1.padEnd(20).substring(0, 20);
    document.getElementById('lcdLine2').textContent = line2.padEnd(20).substring(0, 20);
    document.getElementById('lcdLine3').textContent = line3.padEnd(20).substring(0, 20);
    document.getElementById('lcdLine4').textContent = line4.padEnd(20).substring(0, 20);
}

function updateBoardState(state) {
    const el = document.getElementById('boardState');
    el.textContent = state;
    
    // Color based on state
    if (state === STATE.EMERGENCY || state === STATE.ACCESS_DENIED) {
        el.style.color = '#ff4757';
    } else if (state === STATE.WAITING_CARD || state === STATE.WAITING_PASS) {
        el.style.color = '#ffd32a';
    } else if (state === STATE.BARRIER_OPENING || state === STATE.BARRIER_CLOSING) {
        el.style.color = '#ff9f43';
    } else {
        el.style.color = '#00d4ff';
    }
}

function updateAllDisplays() {
    // Counter & Available
    document.getElementById('counterDisplay').textContent = systemState.counter;
    document.getElementById('availableDisplay').textContent = systemState.available;
    document.getElementById('occupiedCount').textContent = systemState.counter;
    document.getElementById('freeCount').textContent = systemState.available;

    // Available color
    const availEl = document.getElementById('availableDisplay');
    const freeEl = document.getElementById('freeCount');
    if (systemState.available === 0) {
        availEl.style.color = '#ff4757';
        freeEl.style.color = '#ff4757';
    } else if (systemState.available <= 2) {
        availEl.style.color = '#ffd32a';
        freeEl.style.color = '#ffd32a';
    } else {
        availEl.style.color = '#00ff88';
        freeEl.style.color = '#00ff88';
    }

    // Update parking slots
    for (let i = 0; i < TOTAL_SLOTS; i++) {
        const slot = document.getElementById(`slot${i + 1}`);
        if (systemState.slots[i]) {
            slot.classList.add('occupied');
            slot.classList.remove('available');
        } else {
            slot.classList.remove('occupied');
            slot.classList.add('available');
        }
    }

    // Update LCD if idle
    if (systemState.entryState === STATE.IDLE && systemState.exitState === STATE.IDLE && !systemState.isEmergency) {
        updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
    }
}

function activateSensor(sensorId, statusId, ledId, statusText) {
    const sensor = document.getElementById(sensorId);
    const status = document.getElementById(statusId);
    const led = document.getElementById(ledId);

    sensor.classList.add('active');
    status.textContent = statusText;

    // Auto reset after 3 seconds
    setTimeout(() => {
        sensor.classList.remove('active');
        status.textContent = 'Không phát hiện';
    }, 3000);
}

function resetEntryGate() {
    // LEDs off
    document.getElementById('entryGreenLed').classList.remove('on');
    document.getElementById('entryRedLed').classList.remove('on');

    // RFID
    document.getElementById('rfidStatus').textContent = 'Sẵn sàng';
    document.getElementById('rfidLed').style.background = '';
    document.getElementById('rfidLed').style.boxShadow = '';

    // Sensors
    document.getElementById('irSensor1').classList.remove('active');
    document.getElementById('ir1Status').textContent = 'Không phát hiện';
    document.getElementById('irSensor2').classList.remove('active');
    document.getElementById('ir2Status').textContent = 'Không phát hiện';

    // Buttons
    document.getElementById('btnCarArrive').disabled = false;
    document.getElementById('btnValidCard').disabled = true;
    document.getElementById('btnInvalidCard').disabled = true;
    document.getElementById('btnCarPass').disabled = true;
}

function resetExitGate() {
    document.getElementById('exitGreenLed').classList.remove('on');
    document.getElementById('exitRedLed').classList.remove('on');
    document.getElementById('rfidStatusExit').textContent = 'Sẵn sàng';
    document.getElementById('rfidLedExit').style.background = '';
    document.getElementById('rfidLedExit').style.boxShadow = '';
    document.getElementById('irSensor3').classList.remove('active');
    document.getElementById('ir3Status').textContent = 'Không phát hiện';
    document.getElementById('irSensor4').classList.remove('active');
    document.getElementById('ir4Status').textContent = 'Không phát hiện';
    document.getElementById('btnCarExit').disabled = false;
    document.getElementById('btnExitValidCard').disabled = true;
    document.getElementById('btnCarPassExit').disabled = true;
}

function activateBuzzer(duration) {
    const buzzer = document.getElementById('buzzer');
    const label = document.getElementById('buzzerLabel');
    buzzer.classList.add('active');
    label.textContent = 'Buzzer: BẬT';
    label.style.color = '#ff4757';

    if (!systemState.isEmergency) {
        setTimeout(() => {
            if (!systemState.isEmergency) {
                deactivateBuzzer();
            }
        }, duration);
    }
}

function deactivateBuzzer() {
    const buzzer = document.getElementById('buzzer');
    const label = document.getElementById('buzzerLabel');
    buzzer.classList.remove('active');
    label.textContent = 'Buzzer: TẮT';
    label.style.color = '';
}

let barrierTimeouts = { entry: null, exit: null };

function startBarrierTimeout(gate) {
    barrierTimeouts[gate] = setTimeout(() => {
        if (gate === 'entry' && systemState.entryState === STATE.WAITING_PASS) {
            addLog('warning', '[TIMEOUT] Xe không đi qua - Đóng rào chắn cổng vào (timeout)');
            systemState.entryState = STATE.BARRIER_CLOSING;
            document.getElementById('entryBarrierArm').classList.remove('open');
            setTimeout(() => {
                systemState.entryState = STATE.IDLE;
                resetEntryGate();
                updateBoardState(STATE.IDLE);
                updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
                document.getElementById('lcdScreen').className = 'lcd-screen';
                addLog('info', '[SYSTEM] Quay về trạng thái IDLE (timeout)');
            }, 800);
        } else if (gate === 'exit' && systemState.exitState === STATE.WAITING_PASS) {
            addLog('warning', '[TIMEOUT] Xe không đi qua - Đóng rào chắn cổng ra (timeout)');
            systemState.exitState = STATE.BARRIER_CLOSING;
            document.getElementById('exitBarrierArm').classList.remove('open');
            setTimeout(() => {
                systemState.exitState = STATE.IDLE;
                resetExitGate();
                updateLCD('  Parking System  ', '   Available: ' + padNumber(systemState.available) + '   ', '                    ', '  Status: READY   ');
                document.getElementById('lcdScreen').className = 'lcd-screen';
                addLog('info', '[SYSTEM] Quay về trạng thái IDLE (timeout)');
            }, 800);
        }
    }, 10000);
}

function clearBarrierTimeout(gate) {
    if (barrierTimeouts[gate]) {
        clearTimeout(barrierTimeouts[gate]);
        barrierTimeouts[gate] = null;
    }
}

function padNumber(num) {
    return num.toString();
}

// ============ EVENT LOG ============
function addLog(type, message) {
    const container = document.getElementById('logContainer');
    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    
    const now = new Date();
    const time = now.toLocaleTimeString('vi-VN', { hour12: false });
    
    entry.innerHTML = `
        <span class="log-time">${time}</span>
        <span class="log-msg">${message}</span>
    `;
    
    container.appendChild(entry);
    container.scrollTop = container.scrollHeight;

    // Keep max 200 entries
    while (container.children.length > 200) {
        container.removeChild(container.firstChild);
    }
}

function clearLog() {
    const container = document.getElementById('logContainer');
    container.innerHTML = '';
    addLog('info', '[LOG] Đã xóa nhật ký sự kiện');
}
