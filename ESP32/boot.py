# This file is executed on every boot (including wake-boot from deepsleep)
#import esp
#esp.osdebug(None)
#import webrepl
#webrepl.start()
# -*- coding: utf-8 -*-
#
# Copyright 2024 Kevin Lindemark
#
# This program is free software; you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation; either version 2 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this program; if not, see <http://www.gnu.org/licenses/>.
import gc
gc.collect()
import network
from machine import reset, Pin
from time import ticks_ms, sleep, time
import secrets
import requests

ssid = secrets.SSID
password = secrets.PASSWORD
reed = Pin(2, Pin.IN, Pin.PULL_UP)

def do_connect():
    wlan = network.WLAN(network.STA_IF)
    print('WLAN status:', wlan.status())
    wlan.active(True)
    try:
        if not wlan.isconnected():
            print('connecting to network...')
            wlan.connect(ssid, password)
            print('WLAN status:', wlan.status())
            start = ticks_ms()
            while not wlan.isconnected():
                if ticks_ms() - start > 10000:
                    print("Could not connect to wifi!")
                    break

    except Exception as e:
        print(f"WiFi error '{e}' occured, rebooting system")
        reset()
    finally:
        if wlan.isconnected():
            print("Connected to wifi!")
            print(f"wifi statuscode {wlan.status()}")
    return wlan    

pb1 = Pin(4, Pin.IN)

def send_data(cadence):
    url = "http://10.0.0.5/routes"
    
    trip_data = {'username': 'Educaboard', 'km': 125, 'elevation': 24, 'pace': cadence}

    request = requests.post(url, json = trip_data)
    print(request.text)

def record_trip():
    timestamp = time()
    cadence = 0
    print("starting trip")
    while time() < timestamp + 10:
        val1 = reed.value()
        sleep(0.01)
        val2 = reed.value()
    
        if val1 and not val2:
            print("input registered")
            cadence = cadence + 1
            timestamp = time()
            
    # Trip is over. Send data
    send_data(cadence)

wlan = do_connect()

if wlan.isconnected():
    print("Waiting for input")
    while(True):
        val1 = reed.value()
        sleep(0.01)
        val2 = reed.value()
        if val1 and not val2:
            print("signal received to start trip")
            record_trip()

