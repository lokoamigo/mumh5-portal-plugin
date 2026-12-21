// Pointer input for a KWin session through its EIS remote desktop interface.
// Commands on stdin, one per line: "move X Y" (absolute, logical pixels), "down", "up", "click", "dclick", "sleep MS".
#include <libei.h>
#include <systemd/sd-bus.h>
#include <linux/input-event-codes.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static struct ei *ei;
static struct ei_device *dev;
static int resumed;
static uint32_t seq = 1;

static void pump(int ms) {
  struct pollfd p = { .fd = ei_get_fd(ei), .events = POLLIN };
  poll(&p, 1, ms);
  ei_dispatch(ei);
  struct ei_event *e;
  while ((e = ei_get_event(ei))) {
    switch (ei_event_get_type(e)) {
    case EI_EVENT_SEAT_ADDED:
      ei_seat_bind_capabilities(ei_event_get_seat(e), EI_DEVICE_CAP_POINTER_ABSOLUTE, EI_DEVICE_CAP_BUTTON, NULL);
      break;
    case EI_EVENT_DEVICE_ADDED: {
      struct ei_device *d = ei_event_get_device(e);
      if (ei_device_has_capability(d, EI_DEVICE_CAP_POINTER_ABSOLUTE) && ei_device_has_capability(d, EI_DEVICE_CAP_BUTTON))
        dev = ei_device_ref(d);
      break;
    }
    case EI_EVENT_DEVICE_RESUMED:
      if (ei_event_get_device(e) == dev) {
        resumed = 1;
        ei_device_start_emulating(dev, seq++);
      }
      break;
    case EI_EVENT_DISCONNECT:
      fprintf(stderr, "eiptr: disconnected\n");
      exit(1);
    default:
      break;
    }
    ei_event_unref(e);
  }
}

static uint64_t now_us(void) { return ei_now(ei); }

static void frame(void) {
  ei_device_frame(dev, now_us());
  pump(0);
  usleep(16000);
  pump(0);
}

static void button(int down) {
  ei_device_button_button(dev, BTN_LEFT, down);
  frame();
}

int main(void) {
  sd_bus *bus;
  sd_bus_message *reply = NULL;
  sd_bus_error err = SD_BUS_ERROR_NULL;
  if (sd_bus_open_user(&bus) < 0) { fprintf(stderr, "eiptr: no session bus\n"); return 1; }
  if (sd_bus_call_method(bus, "org.kde.KWin", "/org/kde/KWin/EIS/RemoteDesktop", "org.kde.KWin.EIS.RemoteDesktop",
                         "connectToEIS", &err, &reply, "i", 63) < 0) {
    fprintf(stderr, "eiptr: connectToEIS: %s\n", err.message);
    return 1;
  }
  int fd, cookie;
  sd_bus_message_read(reply, "hi", &fd, &cookie);
  fd = dup(fd);
  ei = ei_new_sender(NULL);
  ei_configure_name(ei, "mumh5-test-pointer");
  if (ei_setup_backend_fd(ei, fd) < 0) { fprintf(stderr, "eiptr: setup failed\n"); return 1; }
  for (int i = 0; i < 200 && !resumed; i++) pump(20);
  if (!resumed) { fprintf(stderr, "eiptr: no pointer device\n"); return 1; }

  char line[128];
  while (fgets(line, sizeof line, stdin)) {
    double x, y;
    int ms;
    if (sscanf(line, "move %lf %lf", &x, &y) == 2) {
      ei_device_pointer_motion_absolute(dev, x, y);
      frame();
    } else if (!strncmp(line, "down", 4)) button(1);
    else if (!strncmp(line, "up", 2)) button(0);
    else if (!strncmp(line, "click", 5)) { button(1); button(0); }
    else if (!strncmp(line, "dclick", 6)) { button(1); button(0); button(1); button(0); }
    else if (sscanf(line, "sleep %d", &ms) == 1) {
      for (int t = 0; t < ms; t += 10) pump(10);
    }
  }
  pump(50);
  ei_device_stop_emulating(dev);
  pump(50);
  return 0;
}
