# ZKTeco SenseFace 2A Attendance Integration

This module receives attendance transactions directly from a SenseFace 2A in
TA Push mode. The device remains responsible for retaining transactions while
the network is unavailable. The backend acknowledges a batch only after it is
stored, and `event_key` prevents retransmitted transactions from being counted
twice.

## Database setup

Create the four attendance tables in both configured databases:

```bash
npm run db:sync-attendance
```

Set `ATTENDANCE_DOUBLE_DATABASE=false` only when attendance data should be
written to DB1 without mirroring it to DB2. Dual database writes are enabled by
default.

Devices are discovered automatically by default. Set
`ATTENDANCE_AUTO_REGISTER_DEVICES=false` to require administrators to register
every serial number before the first connection. The default timezone for an
automatically discovered device is `+07:00`; override it with
`ATTENDANCE_DEFAULT_TIMEZONE_OFFSET` when necessary.

## Register the device

Manual registration is optional. When the machine makes its first Push
Protocol request, the backend creates an active device record using the `SN`
query parameter, marks `is_auto_registered` as true, and updates
`last_seen_at`. An administrator can then update its name, location, and
timezone through the API.

To register a device manually before pointing it to this server:

```http
POST /api/attendance-devices
Content-Type: application/json
Cookie: token=<application JWT>

{
  "serial_number": "YOUR_DEVICE_SERIAL",
  "name": "Main Office SenseFace 2A",
  "location": "Main entrance",
  "timezone_offset": "+07:00"
}
```

An explicitly deactivated device remains blocked and will not be reactivated
by automatic discovery.

## Register employees

`device_user_id` must exactly match the PIN/User ID stored on the device:

```http
POST /api/employees
Content-Type: application/json
Cookie: token=<application JWT>

{
  "employee_code": "EMP-001",
  "device_user_id": "1001",
  "full_name": "Example Employee",
  "id_company": 1,
  "id_department": 3,
  "id_division": 1
}
```

Since 2026-11-24 the division must belong to the department sent with it (and a
position, if any, must fit both); otherwise the request fails with 400. See
[org-hierarchy-frontend.md](org-hierarchy-frontend.md).

All employee endpoints and fields (list, create, update, soft delete) are
documented in [employee-frontend.md](employee-frontend.md).

If a device transaction arrived before its employee was registered, link and
process those unmatched transactions afterward:

```http
POST /api/attendances/reprocess/1
Content-Type: application/json
Cookie: token=<application JWT>

{}
```

## Configure SenseFace 2A

On the device:

1. Select `T&A Push` as the device/push mode.
2. Open `COMM` > `Cloud Server Setting` or `ADMS Setting`.
3. Enter this backend's reachable host/IP and port.
4. Select HTTP or HTTPS to match the deployed backend.
5. Use Fixed punch-state mode when employees explicitly select check-in,
   check-out, break, or overtime states.

The device calls these unauthenticated protocol endpoints automatically:

- `GET /iclock/cdata`
- `POST /iclock/cdata?table=ATTLOG`
- `GET /iclock/getrequest`
- `POST /iclock/devicecmd`

Do not put application JWT authentication in front of `/iclock`. Restrict the
endpoint at the firewall or reverse proxy when the device has a stable source
network. For a public endpoint, consider disabling automatic registration after
the expected machines have connected.

## Attendance API

- `GET /api/attendance-devices` lists devices and their online/offline state.
- `GET /api/employees` lists employees; it supports `search`, `id_company`,
  `is_active`, `page`, and `limit`.
- `GET /api/attendances/logs` lists immutable punch events.
- `GET /api/attendances` lists processed daily attendance summaries.

Log and summary endpoints support `date_from`, `date_to`, `id_employee`,
`page`, and `limit`. Log queries additionally support
`id_attendance_device`, `device_user_id`, `punch_type`, and
`processing_status`.

Default punch-state mapping:

| Device state | Punch type |
| --- | --- |
| 0 | `check_in` |
| 1 | `check_out` |
| 2 | `break_out` |
| 3 | `break_in` |
| 4 | `overtime_in` |
| 5 | `overtime_out` |

Unknown states remain available in the raw log as `unknown` and are not used
as check-in or check-out values. Since 2026-12-07 an empty state is also
stored as `unknown` (earlier it was read as `check_in`).

Daily summaries use the earliest check-in, latest check-out, and subtract a
valid break interval. A summary is recomputed from all stored events whenever
a delayed or retransmitted event arrives. Since 2026-12-07 a check-out earlier
than the check-in gives status `incomplete` instead of `present`.

## Late and overtime (since 2026-12-07)

Each daily summary is compared with the work schedule version that applies to
its date (`/api/work-schedules`), read in the device's timezone:

| Field | Meaning |
| --- | --- |
| `id_work_schedule` | Schedule version used; `null` when none applies (all values below are then 0) |
| `late_minutes` | Minutes the first check-in is after `check_in_time` |
| `early_leave_minutes` | Minutes the last check-out is before `check_out_time` |
| `overtime_minutes` | Minutes from `check_out_time` to the last exit punch (`check_out` or `overtime_out`); needs a check-in |
| `overtime_hours` | `overtime_minutes` rounded down to 30-minute blocks: 20 min = 0, 50 min = 0.5, 60 min = 1 |

`GET /api/attendances` also returns `work_schedule` (`id`, `schedule_name`,
`check_in_time`, `check_out_time`).

On a date in the holiday calendar (`holidays`, category `holiday`, weekends
included once generated for the year) the summary has `is_holiday: true`, no
late or early-leave minutes, and all time from check-in to the last exit punch
counts as overtime.

## Leave in attendance (since 2026-12-07)

When a leave request becomes `approved` (director approval, or HR verification
in the referral letter flow), each working day of the leave is written into
`attendances` in the same transaction. Holidays inside the leave get no row.
The leave runs from `start_time` on the first day to `end_time` on the last
day; middle days follow the work schedule.

| Field | Meaning |
| --- | --- |
| `status: "leave"` | Approved leave on this date and no punches |
| `id_leave_request` | The leave request (the earliest one when several cover the date) |
| `id_leave_type` | HR's decided type (`id_hr_decision_leave_type`), else the requested type |
| `leave_start_time`, `leave_end_time` | Leave hours on this date (local time) |
| `leave_minutes` | Leave minutes on this date |
| `is_full_day_leave` | The leave covers the whole scheduled working day |

With punches on a leave day the status follows the punches (`present` /
`incomplete`) and the leave fields stay filled. Late and early-leave minutes
covered by the leave do not count, leave minutes between check-in and
check-out are taken off `work_minutes`, and a check-in followed by leave until
the scheduled check-out is `present`. Overtime ignores leave.

`GET /api/attendances` includes `leave_request` (id, type, dates, times,
duration, total hours, reason) and `leave_type` (`id`, `name`, `is_paid`);
filter leave days with `status=leave`.

## Period recap (since 2026-12-07)

`GET /api/attendances/recap?date_from=2026-11-01&date_to=2026-11-30` returns
one row per employee employed in the period (at most 31 days; optional
`id_employee`, `id_company`, `id_department`, `search`, `page`, `limit`):
`working_days`, `present_days`, `incomplete_days`, `leave_days` (full-day
approved leave without punches), `unpaid_leave_days`, `leave_by_type`
(`id_leave_type`, `name`, `is_paid`, `days`; `name: "Other"` for old leave
without a type), `partial_leave_days`, `total_leave_minutes`, `absent_days`
with `absent_dates`, `holiday_work_days`, `late_days`, `total_late_minutes`,
`total_early_leave_minutes`, `total_work_minutes`, `total_overtime_minutes`
and `total_overtime_hours`. Absence is computed here; no `absent` rows are
stored. A partial-day leave without any punch counts as absent. Future dates,
planned leave included, are not counted. Field rules are in
[attendance.md](attendance.md).

Until 2026-12-07 (before the leave integration) `leave_days` was read from
`leave_requests` directly; it now comes from the attendance rows, so run the
recalculation below once to write leave approved earlier.

Add the columns once per environment (late/overtime and leave columns, and the
`leave` status):

```bash
npm run db:sync-attendance-late-overtime
```

Then rebuild existing summaries (this also writes approved leave), and again
after a schedule version starts on a past date or the holiday calendar
changes:

```http
POST /api/attendances/recalculate
Content-Type: application/json
Cookie: token=<application JWT>

{ "date_from": "2026-11-01", "date_to": "2026-11-30", "id_employee": 12 }
```

`id_employee` is optional; the range is at most 31 days. The response is
`{ "recalculated_count": <employee-days rebuilt> }`.

Decisions and open questions are tracked in
[attendance.md](attendance.md).
