<div align="center">

<img src="docs/img/readme/hero.svg" width="100%" alt="IPTV — плеер для телевизоров Samsung, LG и Android TV">

<br><br>

[![Последняя версия](https://img.shields.io/github/v/release/volnalabs/IPTV?label=%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%8F&color=FF6A4D&style=for-the-badge)](https://github.com/volnalabs/IPTV/releases/latest)
[![Сборка](https://img.shields.io/github/actions/workflow/status/volnalabs/IPTV/build.yml?label=%D1%81%D0%B1%D0%BE%D1%80%D0%BA%D0%B0&style=for-the-badge&color=242836)](https://github.com/volnalabs/IPTV/actions)
[![Загрузки](https://img.shields.io/github/downloads/volnalabs/IPTV/total?label=%D0%B7%D0%B0%D0%B3%D1%80%D1%83%D0%B7%D0%BA%D0%B8&color=242836&style=for-the-badge)](https://github.com/volnalabs/IPTV/releases)
[![Лицензия MIT](https://img.shields.io/badge/%D0%BB%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F-MIT-242836?style=for-the-badge)](LICENSE)

**[Скачать](#download)** &nbsp;·&nbsp; **[Установка](#install)** &nbsp;·&nbsp; [Настройка по QR](#qr-setup) &nbsp;·&nbsp; [Управление](#controls) &nbsp;·&nbsp; [Плагины](#plugins) &nbsp;·&nbsp; [Вопросы](#faq)

<br>

<img src="docs/img/tv-guide.jpg" width="100%" alt="Гид на телевизоре: разделы, плитки каналов и телепрограмма">

<sub>Интерфейс Solid Dark Tech для телевизоров: разделы слева, плитки каналов посередине, телепрограмма справа.</sub>

</div>

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="features"></a>

## <img src="docs/img/readme/s-features.svg" width="36" height="36" align="top" alt=""> Возможности

Приложение создано строго для телевизоров и ТВ-приставок (**Samsung TV**, **LG TV**, **Android TV**): никакой перегруженности, плавная работа на слабом железе ТВ и управление с обычного пульта.

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/img/readme/f-guide.svg" width="52" height="52" align="left" alt="">

**Современный ТВ-интерфейс Solid Dark Tech**<br>
Чёткие контуры фокуса, высокая контрастность и компактный инфобар (OSD) внизу кадра без тяжёлых размытий и лишнего затемнения экрана.

</td>
<td width="50%" valign="top">

<img src="docs/img/readme/f-zap.svg" width="52" height="52" align="left" alt="">

**Мгновенное переключение и управление потоком**<br>
Кнопки ▲▼ листают каналы без задержек, а прямо во время просмотра доступны выбор аудиодорожки, субтитров, формата кадра (Вписать / Заполнить / 16:9 / 4:3) и режима буфера.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/img/readme/f-epg.svg" width="52" height="52" align="left" alt="">

**Быстрый EPG с кэшированием без лагов**<br>
Телепрограмма хранится в компактном локальном кэше (24 ч, поддержка ETag / 304) и фильтруется только по каналам плейлиста. Разбор идёт микро-тиками и мгновенно уступает место нажатиям пульта.

</td>
<td width="50%" valign="top">

<img src="docs/img/readme/f-playlists.svg" width="52" height="52" align="left" alt="">

**Настройка только с телефона по QR-коду**<br>
Не нужно вводить длинные ссылки пультом: наведите камеру телефона на QR-код на экране ТВ и отправьте плейлист (`.m3u` / `.m3u8`), отдельную ссылку EPG или плагин (`.js`).

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/img/readme/f-archive.svg" width="52" height="52" align="left" alt="">

**Архив и сетка телепрограммы**<br>
Прошедшие передачи (если провайдер отдаёт `catchup`) включаются с начала и перематываются по шкале. В гиде доступна полная сетка «каналы × время».

</td>
<td width="50%" valign="top">

<img src="docs/img/readme/f-number.svg" width="52" height="52" align="left" alt="">

**Умный ввод номера и поиск**<br>
Цифры пульта сразу показывают подходящие каналы, а поиск по каналам, передачам и записям работает через встроенную ТВ-клавиатуру.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/img/readme/f-fav.svg" width="52" height="52" align="left" alt="">

**Несколько плейлистов и избранное**<br>
Удержите OK на канале — он сразу в избранном. Переключать плейлисты можно прямо из шапки гида.

</td>
<td width="50%" valign="top">

<img src="docs/img/readme/f-update.svg" width="52" height="52" align="left" alt="">

**Плагины и самообновление**<br>
Поддержка JS-плагинов (изменение списка каналов и адресов потоков) и автоматическое обновление без повторной установки пакета.

</td>
</tr>
</table>

> [!NOTE]
> Встроенных каналов в приложении нет — нужна ссылка на плейлист от вашего провайдера. Без рекламы, аккаунтов и телеметрии.

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="download"></a>

## <img src="docs/img/readme/s-download.svg" width="36" height="36" align="top" alt=""> Скачать

<table>
<tr>
<td width="50%"><a href="https://github.com/volnalabs/IPTV/releases/latest/download/iptv-samsung.wgt"><img src="docs/img/readme/d-samsung.svg" width="100%" alt="iptv-samsung.wgt — Samsung TV (Tizen)"></a></td>
<td width="50%"><a href="https://github.com/volnalabs/IPTV/releases/latest/download/iptv-lg.ipk"><img src="docs/img/readme/d-lg.svg" width="100%" alt="iptv-lg.ipk — LG TV (webOS)"></a></td>
</tr>
<tr>
<td width="50%"><a href="https://github.com/volnalabs/IPTV/releases/latest/download/iptv.apk"><img src="docs/img/readme/d-apk.svg" width="100%" alt="iptv.apk — Android TV и ТВ-приставки"></a></td>
<td width="50%"><a href="https://github.com/volnalabs/IPTV/releases"><img src="docs/img/readme/p-all.svg" width="100%" alt="Все релизы и прошлые версии"></a></td>
</tr>
</table>

| Платформа | Файл | Инструкция |
|---|---|---|
| **Samsung TV** (Tizen 2.4 и новее) | [`iptv-samsung.wgt`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv-samsung.wgt) | [Установка через EasyTizen](#samsung) |
| **LG TV** (webOS 3.0 и новее) | [`iptv-lg.ipk`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv-lg.ipk) | [Установка через webOS Dev Manager](#lg) |
| **Android TV / Google TV** и ТВ-приставки | [`iptv.apk`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv.apk) | [Установка на Android TV](#android-tv) |

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="look"></a>

## <img src="docs/img/readme/s-look.svg" width="36" height="36" align="top" alt=""> Как это выглядит на телевизоре

<table>
<tr>
<td width="50%"><img src="docs/img/tv-osd.jpg" alt="Эфир"><br><sub><b>Эфир.</b> Компактный инфобар внизу экрана. ◀ — гид, ▶ — программа канала</sub></td>
<td width="50%"><img src="docs/img/tv-programme.jpg" alt="Программа канала"><br><sub><b>Программа канала.</b> Прошедшие передачи со значком ⟲ можно смотреть в записи</sub></td>
</tr>
<tr>
<td><img src="docs/img/tv-grid.jpg" alt="Сетка телепрограммы"><br><sub><b>Сетка «каналы × время».</b> Видно, что идёт на соседних каналах</sub></td>
<td><img src="docs/img/tv-number.jpg" alt="Ввод номера"><br><sub><b>Номер канала.</b> Набрали «1» — сразу показаны подходящие каналы</sub></td>
</tr>
<tr>
<td><img src="docs/img/tv-search.jpg" alt="Поиск"><br><sub><b>Поиск.</b> Встроенная экранная клавиатура; каналы, передачи и записи по разделам</sub></td>
<td><img src="docs/img/tv-archive.jpg" alt="Запись передачи"><br><sub><b>Архив.</b> Шкала перемотки: ◀ ▶ двигают метку, точное время видно над ней</sub></td>
</tr>
<tr>
<td><img src="docs/img/tv-actions.jpg" alt="Избранное"><br><sub><b>Избранное.</b> Удержание OK сразу добавляет или убирает канал</sub></td>
<td><img src="docs/img/tv-playlists.jpg" alt="Выбор плейлиста"><br><sub><b>Плейлисты.</b> Мгновенное переключение прямо из шапки гида</sub></td>
</tr>
<tr>
<td><img src="docs/img/tv-settings.jpg" alt="Настройки"><br><sub><b>Настройки и QR.</b> Добавление плейлистов, EPG и плагинов с телефона</sub></td>
<td><img src="docs/img/tv-plugin.jpg" alt="Карточка плагина"><br><sub><b>Плагины.</b> Порядок работы, статус, включение и удаление</sub></td>
</tr>
</table>

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="install"></a>

## <img src="docs/img/readme/s-install.svg" width="36" height="36" align="top" alt=""> Установка

Выберите ваш телевизор — откроется пошаговая инструкция:

<table>
<tr>
<td width="33%"><a href="#samsung"><img src="docs/img/readme/p-samsung.svg" width="100%" alt="Samsung TV (Tizen)"></a></td>
<td width="33%"><a href="#lg"><img src="docs/img/readme/p-lg.svg" width="100%" alt="LG TV (webOS)"></a></td>
<td width="33%"><a href="#android-tv"><img src="docs/img/readme/p-androidtv.svg" width="100%" alt="Android TV и приставки"></a></td>
</tr>
</table>

<a name="samsung"></a>

### Samsung TV (Tizen) — через EasyTizen (рекомендуется)

Рекомендуемый и самый быстрый способ установить [`iptv-samsung.wgt`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv-samsung.wgt) на Samsung TV — утилита **[EasyTizen](https://github.com/volnalabs/EasyTizen)**. Она сама создаёт сертификат, подписывает `.wgt` и устанавливает приложение по Wi-Fi — **без Tizen Studio и SDK**, в том числе прямо со смартфона Android.

#### <img src="docs/img/readme/step-1.svg" width="28" height="28" align="top" alt="Шаг 1"> Скачайте EasyTizen и пакет приложения

Скачайте пакет [`iptv-samsung.wgt`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv-samsung.wgt) и **[EasyTizen](https://github.com/volnalabs/EasyTizen/releases/latest)** на устройство, подключённое к той же сети Wi-Fi, что и телевизор:

| Устройство для установки | Скачать EasyTizen |
|---|---|
| **Android** (установка прямо с телефона, компьютер не нужен) | [`EasyTizen-Android.apk`](https://github.com/volnalabs/EasyTizen/releases/latest/download/EasyTizen-Android.apk) |
| **Windows** (64-bit) | [`EasyTizen-Windows-x64-Setup.exe`](https://github.com/volnalabs/EasyTizen/releases/latest/download/EasyTizen-Windows-x64-Setup.exe) |
| **macOS** (Apple Silicon и Intel) | [`EasyTizen-macOS.app.tar.gz`](https://github.com/volnalabs/EasyTizen/releases/latest/download/EasyTizen-macOS.app.tar.gz) |
| **Linux** (x64 AppImage) | [`EasyTizen-Linux-x64.AppImage`](https://github.com/volnalabs/EasyTizen/releases/latest/download/EasyTizen-Linux-x64.AppImage) |

Запустите **EasyTizen** — на главном экране отобразится ваш **Host PC IP** (локальный IP-адрес устройства).

#### <img src="docs/img/readme/step-2.svg" width="28" height="28" align="top" alt="Шаг 2"> Включите режим разработчика на Samsung TV

1. Откройте на телевизоре раздел **Apps** (Приложения).
2. Наберите на пульте **1 2 3 4 5** (если на пульте нет цифровых кнопок, нажмите **123** и выберите цифры на экране).
3. Включите **Developer Mode**, введите **Host PC IP** из EasyTizen и нажмите **OK**.
4. **Перезагрузите телевизор:** удерживайте кнопку питания на пульте, пока телевизор полностью не перезапустится. В разделе Apps появится отметка **Develop mode**.

#### <img src="docs/img/readme/step-3.svg" width="28" height="28" align="top" alt="Шаг 3"> Установите `iptv-samsung.wgt`

1. В **EasyTizen** нажмите **«Найти телевизоры»** (или введите IP телевизора вручную) и выберите ваш Samsung TV.
2. Выберите скачанный файл `iptv-samsung.wgt` и нажмите установить.
3. **EasyTizen** автоматически подберёт или создаст сертификат (для Tizen 7 и новее понадобится бесплатная учётная запись Samsung; на более ранних моделях вход не требуется), подпишет пакет и установит его на телевизор.

Готово — приложение **IPTV** появится в разделе **Apps**.

<details>
<summary><b>Если не получается подключиться к Samsung TV</b></summary>

<br>

| Что происходит | Что проверить |
|---|---|
| EasyTizen не находит телевизор | Телефон/компьютер и телевизор должны быть в одной локальной сети (один роутер) · попробуйте ввести IP телевизора вручную (Настройки → Общие → Сеть → Состояние сети) |
| Не подключается к порту `26101` | Проверьте, что в **Host PC IP** указан именно адрес устройства с EasyTizen, а телевизор был **перезагружен** удержанием кнопки питания |
| Ошибка сертификата на Tizen 7+ | Войдите в бесплатную учётную запись Samsung в окне сертификата EasyTizen — Tizen 7+ требует подпись аккаунтом Samsung |

</details>

> [!TIP]
> **Обновления приходят автоматически:** после первой установки приложение само находит новые версии и обновляется по кнопке **«Обновить»** внутри ТВ. Повторять установку через EasyTizen потребуется только в редких случаях, когда меняется сама оболочка пакета.

<sub><a href="#install">↑ к выбору телевизора</a></sub>

---

<a name="lg"></a>

### LG TV (webOS)

Установка [`iptv-lg.ipk`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv-lg.ipk) выполняется через режим разработчика LG с помощью **[webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop/releases/latest)** (или через **Homebrew Channel**, если он уже установлен на телевизоре).

#### <img src="docs/img/readme/step-1.svg" width="28" height="28" align="top" alt="Шаг 1"> Включите Developer Mode на LG TV

1. Создайте бесплатную учётную запись разработчика на [webostv.developer.lge.com](https://webostv.developer.lge.com/).
2. На телевизоре откройте **LG Content Store** (Apps), найдите и установите приложение **Developer Mode**.
3. Запустите **Developer Mode**, войдите под учётной записью разработчика и включите **Dev Mode Status** (телевизор перезагрузится).
4. Снова откройте **Developer Mode** и включите **Key Server**. Запишите **IP-адрес** телевизора и **Passphrase** (кодовую фразу).

#### <img src="docs/img/readme/step-2.svg" width="28" height="28" align="top" alt="Шаг 2"> Установите `iptv-lg.ipk` через webOS Dev Manager

1. Скачайте [`iptv-lg.ipk`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv-lg.ipk) и **[webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop/releases/latest)**.
2. Откройте **webOS Dev Manager**, нажмите **Add Device**, укажите **IP-адрес** телевизора и **Passphrase** из Developer Mode.
3. Нажмите **Install** и выберите скачанный файл `iptv-lg.ipk`.

Готово — приложение **IPTV** появится в списке приложений LG TV.

> [!WARNING]
> **Продлевайте таймер Developer Mode:** режим разработчика LG действует ограниченное время (обычно до 1000 часов). Когда таймер истекает, телевизор **удаляет** приложения, установленные через него. Периодически открывайте **Developer Mode** на ТВ и нажимайте **Extend** (либо включите автопродление в webOS Dev Manager / Homebrew Channel).

<details>
<summary><b>Альтернатива: установка через CLI (@webos-tools/cli)</b></summary>

```sh
npm install -g @webos-tools/cli
ares-setup-device          # add -> Device Name: tv, IP, порт 9922, пользователь prisoner
ares-novacom --device tv --getkey
ares-install --device tv iptv-lg.ipk
```

</details>

> [!TIP]
> **Обновления приходят автоматически:** после установки приложение обновляет веб-часть самостоятельно по кнопке **«Обновить»**, сохраняя плейлисты, избранное и плагины.

<sub><a href="#install">↑ к выбору телевизора</a></sub>

---

<a name="android-tv"></a>

### Android TV, Google TV и ТВ-приставки

Поддерживаются как сертифицированные телевизоры и приставки (**Android TV / Google TV**), так и обычные **AOSP ТВ-приставки** (Ugoos, Tanix и др.).

1. **Через Downloader (прямо с телевизора):** установите из Google Play приложение **Downloader**, введите ссылку и подтвердите установку (разрешите установку из неизвестных источников для Downloader):
   ```
   https://github.com/volnalabs/IPTV/releases/latest/download/iptv.apk
   ```
2. **Или с флешки:** скачайте [`iptv.apk`](https://github.com/volnalabs/IPTV/releases/latest/download/iptv.apk), скопируйте на USB-флешку и откройте файл через любой файловый менеджер на ТВ.

При первом запуске и в настройках на экране отображается QR-код: наведите камеру телефона (в той же сети Wi-Fi) и отправьте ссылку на плейлист, EPG или плагин прямо на телевизор.

<sub><a href="#install">↑ к выбору телевизора</a></sub>

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="qr-setup"></a>

## <img src="docs/img/readme/s-install.svg" width="36" height="36" align="top" alt=""> Как работает QR-настройка

В приложении полностью убран неудобный набор ссылок с пульта телевизора — экранная клавиатура оставлена только для поиска каналов и передач.

- **Android TV:** поднимает локальный веб-сервер прямо на телевизоре. Телефон и телевизор должны находиться в одной локальной сети Wi-Fi.
- **Samsung TV и LG TV:** QR-код рисуется локально на телевизоре (встроенный SVG, без внешних сервисов) и открывает страницу [`docs/pair/index.html`](docs/pair/index.html) (`https://volnalabs.github.io/IPTV/pair/`). Перед отправкой через релей ссылка шифруется ключом из `#hash` (фрагмент не попадает на сервер GitHub Pages), а телевизор забирает её лёгким ES5 `XMLHttpRequest`-поллингом (работает даже на старых Tizen 2.4).

<details>
<summary><b>Для владельцев форка: включение GitHub Pages и собственный Cloudflare Worker</b></summary>

<br>

1. **GitHub Pages:** в настройках репозитория откройте **Settings → Pages**, выберите **Deploy from a branch**, ветку **`main`** и папку **`/docs`**. Страница станет доступна по адресу `https://<user>.github.io/<repo>/pair/`.
2. **Свой релей (по желанию):** из коробки используется публичный релей `https://ntfy.sh` (передаются только зашифрованные данные). Чтобы переключиться на собственный сервер, задеплойте готовый Cloudflare Worker из [`relay/worker.js`](relay/worker.js) (опционально подключив KV namespace `PAIR_KV`, TTL 10 минут) и замените одну строку `PAIR_RELAY_URL` в начале [`web/app.js`](web/app.js).

</details>

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="controls"></a>

## <img src="docs/img/readme/s-controls.svg" width="36" height="36" align="top" alt=""> Управление с пульта

Подсказки для активного экрана всегда видны в нижней строке.

| Кнопка пульта | Во время просмотра | В гиде |
|---|---|---|
| **OK** | Открыть гид (в архиве — пауза и панель перемотки) | Включить канал или передачу |
| **▲ ▼** или **CH+/CH−** | Быстрое переключение каналов (поток стартует после паузы) | Перемещение по списку |
| **◀ ▶** | ◀ — гид каналов, ▶ — программа текущего канала (в архиве — перемотка) | Переход между колонками: разделы ◀ каналы ▶ программа |
| **0–9** | Умный ввод номера канала с подсказками | То же |
| **Удержать OK** | Добавить / убрать канал из избранного | То же (в настройках — меню действий) |
| **Назад** | Скрыть инфобар; повторно за 2 с — выход (в архиве — в прямой эфир) | Закрыть слой |
| **Красная / Зелёная / Жёлтая / Синяя** | Поиск / Избранное / Программа / Настройки | То же |
| **Audio / Subtitles / Aspect / Tools (Menu)** | Аудиодорожка, субтитры, формат кадра, параметры потока | — |

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="plugins"></a>

## <img src="docs/img/readme/s-plugins.svg" width="36" height="36" align="top" alt=""> Плагины

Плагин — небольшой файл `.js`, который умеет фильтровать, сортировать, переименовывать каналы или менять адреса потоков. Один и тот же плагин работает на Samsung TV, LG TV и Android TV.

**Установка:** откройте на телевизоре **Настройки → Плагины → Добавить плагин**, отсканируйте QR-код телефоном и отправьте прямую ссылку на `.js`-файл (например, `https://raw.githubusercontent.com/volnalabs/IPTV/main/plugins/sort-by-name.js`).

```js
IPTV.plugin({
  id: 'no-shops',
  name: 'Без телемагазинов',
  playlist: function (channels) {
    return channels.filter(function (c) { return c.group !== 'Телемагазины'; });
  }
});
```

Полное руководство — в [docs/PLUGINS.md](docs/PLUGINS.md), примеры — в [plugins/](plugins).

> [!WARNING]
> Плагин получает доступ к списку каналов и ссылкам потоков. Устанавливайте плагины только из источников, которым доверяете.

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="faq"></a>

## <img src="docs/img/readme/s-faq.svg" width="36" height="36" align="top" alt=""> Вопросы и ответы

<details>
<summary><b>Какие плейлисты и потоки поддерживаются?</b></summary>

<br>

Плейлисты M3U / M3U8 по ссылкам `http://` и `https://` с поддержкой `url-tvg`, `tvg-shift`, `catchup` / `catchup-days` / `catchup-source`, пользовательских `User-Agent`, `Referer` и `#EXTHTTP`. На Samsung TV и LG TV поддерживаются потоки HLS (`.m3u8`) и форматы встроенного ТВ-плеера (AVPlay на Samsung), на Android TV (Media3/ExoPlayer) также поддерживаются прямые MPEG-TS и расширенные аудио/субтитры.

</details>

<details>
<summary><b>Почему телепрограмма больше не тормозит пульт и не качается заново после выключения ТВ?</b></summary>

<br>

Телепрограмма сохраняется в компактном локальном кэше на 24 часа и при включении телевизора подгружается сразу из кэша без лишнего сетевого запроса. При обновлении сохраняются только каналы текущего плейлиста и окно архива строго под `catchup-days` каждого канала, поддерживаются `ETag` / `304 Not Modified`, а фоновый разбор на Samsung/LG TV идёт короткими микро-тиками и автоматически ставится на паузу при каждом нажатии пульта. Принудительно обновить программу всегда можно кнопкой **«Обновить телепрограмму»** в разделе **Настройки → Плейлисты**.

</details>

<details>
<summary><b>Как работают обновления?</b></summary>

<br>

- **Samsung TV и LG TV:** приложение проверяет релизы GitHub, скачивает бандл `iptv-web.json` и перезапускается уже в новой версии — каналы, избранное и плагины сохраняются.
- **Android TV:** приложение само скачивает новый `iptv.apk` и открывает системное окно обновления.

Автопроверку можно выключить в **Настройки → Приложение**.

</details>

<details>
<summary><b>Приложение куда-то отправляет мои данные?</b></summary>

<br>

Нет. Приложение обращается только к вашему плейлисту, EPG, логотипам каналов и к GitHub Releases для проверки обновлений. При отправке ссылки с телефона на Samsung/LG TV данные шифруются ключом из QR-кода перед передачей через релей.

</details>

<p align="center"><img src="docs/img/readme/divider.svg" width="100%" height="24" alt=""></p>

<a name="dev"></a>

## <img src="docs/img/readme/s-dev.svg" width="36" height="36" align="top" alt=""> Для разработчиков

<details>
<summary><b>Структура репозитория и сборка ТВ-пакетов</b></summary>

<br>

```
app/       Android TV приложение (Kotlin, Media3/ExoPlayer, Leanback)
web/       Веб-основа для Samsung TV (Tizen) и LG TV (webOS), строгий ES5
shared/    Общая среда выполнения плагинов (ES5)
samsung/   Манифест и конфиг Tizen (.wgt)
lg/        Манифест и конфиг webOS (.ipk)
docs/pair/ Страница отправки ссылок с телефона (GitHub Pages)
relay/     Cloudflare Worker релей для QR-обмена (worker.js)
plugins/   Примеры плагинов
```

```sh
# Android TV (требуется JDK 17)
./gradlew :app:assembleRelease
./gradlew :app:testDebugUnitTest

# Samsung TV (.wgt), LG TV (.ipk) и OTA-бандл iptv-web.json (требуется Node.js)
sh scripts/build-web.sh samsung build/samsung 1.0.0
sh scripts/build-web.sh lg build/lg 1.0.0
node scripts/bundle-web.js 1.0.0 build/iptv-web.json
```

CI и выпуск релизов описаны в [.github/workflows/build.yml](.github/workflows/build.yml).

</details>

<a name="license"></a>

## <img src="docs/img/readme/s-license.svg" width="36" height="36" align="top" alt=""> Лицензия

[MIT](LICENSE). В состав входят [hls.js](https://github.com/video-dev/hls.js) (Apache 2.0), [fflate](https://github.com/101arrowz/fflate) (MIT), [Media3](https://github.com/androidx/media) (Apache 2.0), [ZXing](https://github.com/zxing/zxing) (Apache 2.0) и шрифт Onest (SIL Open Font License 1.1).
