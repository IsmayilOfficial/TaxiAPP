<template>
   <v-app id="inspire">
    <v-layout>
      <v-flex xs12 sm12 >
      <v-flex xs12 sm6 md3>
       </v-flex>
       <v-card>

          <v-alert
            :value="true"
            type="success"
            v-if="driver && diverMatrix && !driver.message"
          >
            <span>Your driver </span><span style="font-size: 16px; font-weight: bold">{{driver.driver_name + ' ('+driver.driver_mobile_num +') ' }}
              </span> now at <span style="font-size: 16px; font-weight: bold" >{{ diverMatrix.originAddresses }}</span><span> will arrives in  </span>
              <span style="font-size: 16px; font-weight: bold" >{{ diverMatrix.distance }}.</span><span v-if="diverMatrix.ride_cost"> The ride will cost </span>
              <span style="font-size: 16px; font-weight: bold" v-if="diverMatrix.ride_cost">{{ diverMatrix.ride_cost }}.</span>
          </v-alert>

           <v-alert
            :value="true"
            type="error"
            v-if="driver && diverMatrix && !!driver.message"
          >
           <span style="font-size: 16px; font-weight: bold">{{driver.message}}</span>
          </v-alert>

          <v-alert
            :value="true"
            type="warning"
            v-if="bookingError"
          >
           <span style="font-size: 14px; font-weight: bold">{{bookingError}}</span>
          </v-alert>

          <gmap-map
          ref="mapcanvas"
          :center="center"
          :zoom="13"
          style="width:100%;  height: 450px;">
          <gmap-marker
            :key="index"
            v-for="(m, index) in validMarkers"
            :position="m.position"
            @click="center=m.position">
          </gmap-marker>
         </gmap-map>

          <v-card-title>
          <v-flex xs12 md4>
            <h2>Pickup Address</h2>
            <gmap-autocomplete
            ref="pickupInput"
            style="width: 300px; height: 40px; padding-right: 20px"
            placeholder="Present Location (Tartu)"
              @place_changed="setCurrentPlace">
            </gmap-autocomplete>
            <div class="text-xs-center">
              <v-btn primary @click="setPickupAddress" color="green">
              Change Pickup
              </v-btn>
            </div>
          </v-flex>

        <v-flex xs12 md4>
            <h2>Destination Address</h2>
            <gmap-autocomplete
            ref="destInput"
            style="width: 300px; height: 40px; padding-right: 20px"
            placeholder="Destination Address Required"
            autofocus
              @place_changed="setPlace">
            </gmap-autocomplete>
            <div class="text-xs-center">
              <v-btn primary @click="addMarker" color="green">
              Set Destination
              </v-btn>
            </div>
          </v-flex>

          <v-flex xs12 md4 v-if="!!booking">
            <span style="font-size: 16px; font-weight: bold" >Distance: </span><span >{{booking.distance}}</span><br>
            <span style="font-size: 16px; font-weight: bold" >Duration: </span><span >{{booking.duration}}</span><br>
            <span style="font-size: 16px; font-weight: bold" >Origin Address: </span><span >{{booking.originAddresses}}</span><br>
            <span style="font-size: 16px; font-weight: bold" >Destination Address: </span><span >{{booking.destinationAddresses}}</span><br>
          <v-alert
            :value="true"
            type="info"
            outline
            v-if="driver && diverMatrix && !driver.message">
            <span >Rate Your Driver: </span><v-rating x-large style="margin: 0;" @change="ratingChange()" v-model="rating"></v-rating>
          </v-alert>
          </v-flex>
         </v-card-title>

         <v-card-actions >
             <v-flex xs4 sm1 md1></v-flex>
            <v-flex xs12 sm6 md3>
              <v-text-field prepend-icon="person" v-model="user.fullname" name="fullname" label="Full Name" type="text"></v-text-field>
            </v-flex>
            <v-flex xs4 sm1 md1></v-flex>
            <v-flex xs12 sm6 md3>
              <v-text-field prepend-icon="phone" v-model="user.phone" name="phone" label="Mobile Number" type="text"></v-text-field>
            </v-flex>
             <v-flex xs4 sm1 md1></v-flex>
            <v-btn @click="bookTaxi" large color="info">Book Now</v-btn>
          </v-card-actions>
        </v-card>
      </v-flex>
    </v-layout>
  </v-app>
</template>

<script>
export default {
  name: "GoogleMap",
  data() {
    return {
      places: [],
      destinationPlace: null,
      currentPlace: null,
      bookingError: ''
    };
  },
 computed:{
      booking() {
        return this.$store.getters.booking;
      },
      fullnamegetter(){
        return this.$store.getters.full_name;
      },
      rating: {
        get: function () {
          return this.initialRating
        },
        set: function (newValue) {
          if (!this.driver || !this.driver.driver_id) return;
          const newRateObject = {
            "rate": {
              "driver_id": this.driver.driver_id,
              "customer_rating": newValue
            }
          }
          this.$store.dispatch('pushRating', newRateObject);
        }
      },
      initialRating(){
        return this.$store.getters.rating
      },
      driver(){
        return this.$store.getters.driver;
      },
      diverMatrix(){
        return this.$store.getters.driverMatrix;
      },
      phonegetter(){
        return this.$store.getters.phone;
      },
      user(){ return {
          fullname: this.fullnamegetter,
          phone: this.phonegetter
        }
      },
      pickupgetter(){
        return this.$store.getters.pickup;
      },
      destinationgetter(){
        return this.$store.getters.destination;
      },
      markers(){
        return [
          { position: this.pickupgetter },
          { position: this.destinationgetter }
        ]
      },
      validMarkers(){
        return this.markers.filter(m => m && m.position && m.position.lat != null && m.position.lng != null);
      },
      center(){
        return this.$store.getters.pickup;
      }
   },
  mounted() {
    this.$store.dispatch('clearBooking')
    this.geolocate();
  },

  methods: {
    setPlace(place) {
      this.destinationPlace = place;
      this.bookingError = '';
    },
    setCurrentPlace(place){
      this.currentPlace = place;
      this.bookingError = '';
    },
    setPickupAddress(){
      if (this.currentPlace && this.currentPlace.geometry) {
         let center = {
          lat: this.currentPlace.geometry.location.lat(),
          lng: this.currentPlace.geometry.location.lng()
        };
        this.$store.dispatch('pickup', center)
        if (this.destinationgetter) {
          this.getRoute();
          this.getDistance();
        }
       } else {
         const inputEl = this.$refs.pickupInput && this.$refs.pickupInput.$el;
         const text = inputEl && inputEl.value ? inputEl.value.trim() : 'Tartu City Center';
         this.$store.dispatch('setBookerAddress', text);
         if (this.destinationgetter) {
           this.computeFallbackBooking(text, null);
         }
       }
    },
    getDistance(){
      if (!this.markers[0].position || !this.markers[1].position) return;
      if (typeof google !== 'undefined' && google.maps && google.maps.DistanceMatrixService) {
        try {
          var service = new google.maps.DistanceMatrixService();
          service.getDistanceMatrix(
            {
              origins: [new google.maps.LatLng(this.markers[0].position.lat, this.markers[0].position.lng)],
              destinations: [new google.maps.LatLng(this.markers[1].position.lat, this.markers[1].position.lng)],
              travelMode: 'DRIVING'
            }, this.distanceMatrixCallBack);
          return;
        } catch (e) {
          // fallback below
        }
      }
      this.computeFallbackBooking();
    },
    distanceMatrixCallBack(response){
      if (response && response.rows && response.rows[0] && response.rows[0].elements && response.rows[0].elements[0] && response.rows[0].elements[0].status === 'OK') {
        this.$store.dispatch('setBookTripData', response);
      } else {
        this.computeFallbackBooking();
      }
    },
    computeFallbackBooking(originLabel, destLabel) {
      const p = this.pickupgetter || { lat: 58.3780, lng: 26.7290 };
      const d = this.destinationgetter || { lat: 58.3852, lng: 26.7350 };
      const R = 6371;
      const dLat = ((d.lat - p.lat) * Math.PI) / 180;
      const dLng = ((d.lng - p.lng) * Math.PI) / 180;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos((p.lat * Math.PI) / 180) * Math.cos((d.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      const km = Math.max(0.5, R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
      const mins = Math.max(2, Math.round((km / 35) * 60));

      const pickupEl = this.$refs.pickupInput && this.$refs.pickupInput.$el;
      const destEl = this.$refs.destInput && this.$refs.destInput.$el;
      const orig = originLabel || (pickupEl && pickupEl.value) || this.$store.state.booking.bookersLocation || 'Tartu Pickup';
      const dest = destLabel || (destEl && destEl.value) || 'Tartu Destination';

      this.$store.dispatch('setBookTripData', {
        originAddresses: [orig],
        destinationAddresses: [dest],
        rows: [{
          elements: [{
            distance: { text: `${km.toFixed(1)} km` },
            duration: { text: `${mins} mins` }
          }]
        }]
      });
    },
    getRoute () {
      if (!this.markers[0].position || !this.markers[1].position) return;
      if (typeof google === 'undefined' || !google.maps || !google.maps.DirectionsService || !this.$refs.mapcanvas || !this.$refs.mapcanvas.$mapObject) {
        return;
      }
      try {
        let newInstance = new google.maps.DirectionsService()
        let directionsDisplay = new google.maps.DirectionsRenderer()
        directionsDisplay.setMap(null)
        directionsDisplay.setMap(this.$refs.mapcanvas.$mapObject)
        newInstance.route({
          origin: new google.maps.LatLng(this.markers[0].position.lat, this.markers[0].position.lng),
          destination: new google.maps.LatLng(this.markers[1].position.lat, this.markers[1].position.lng),
          travelMode: 'DRIVING'
        }, function (response, status) {
          if (status === 'OK') {
            directionsDisplay.setDirections(null)
            directionsDisplay.setDirections(response)
          }
        })
      } catch (e) {
        console.warn('Directions unavailable:', e);
      }
    },
    addMarker() {
      this.bookingError = '';
      if (this.destinationPlace && this.destinationPlace.geometry) {
        let destination = {
          lat: this.destinationPlace.geometry.location.lat(),
          lng: this.destinationPlace.geometry.location.lng()
        };
        this.$store.dispatch('destination', destination)
        this.getRoute();
        this.getDistance();
      } else {
        const destEl = this.$refs.destInput && this.$refs.destInput.$el;
        const text = destEl && destEl.value ? destEl.value.trim() : '';
        if (!text) {
          this.bookingError = 'Please enter a destination address first.';
          return;
        }
        // Fallback destination offset near Tartu when Google Places autocomplete isn't active
        const p = this.pickupgetter || { lat: 58.3780, lng: 26.7290 };
        this.$store.dispatch('destination', { lat: p.lat + 0.015, lng: p.lng + 0.018 });
        this.computeFallbackBooking(null, text);
      }
    },
    geolocate: function() {
      if (!navigator.geolocation) {
        this.$store.dispatch('setBookerAddress', 'Tartu, Estonia');
        return;
      }
      navigator.geolocation.getCurrentPosition(position => {
        let center = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        this.$store.dispatch('pickup', center)
        this.getAddress()
      }, () => {
        this.$store.dispatch('setBookerAddress', 'Tartu, Estonia');
      });
    },
    getAddress(){
      if (typeof google !== 'undefined' && google.maps && google.maps.Geocoder) {
        try {
          let google_maps_geocoder = new google.maps.Geocoder();
          google_maps_geocoder.geocode(
            { 'latLng': this.center },
            (results, status) => {
              if (status === 'OK' && results && results[0]) {
                this.$store.dispatch('setBookerAddress', results[0].formatted_address);
              } else {
                this.$store.dispatch('setBookerAddress', `${this.center.lat.toFixed(4)}, ${this.center.lng.toFixed(4)}`);
              }
            }
          );
          return;
        } catch (e) {
          // fallback below
        }
      }
      this.$store.dispatch('setBookerAddress', `${this.center.lat.toFixed(4)}, ${this.center.lng.toFixed(4)}`);
    },
    bookTaxi(){
      this.bookingError = '';
      if (!this.$store.getters.destination) {
        this.addMarker();
        if (!this.$store.getters.destination) {
          return;
        }
      }
      const bookingInfo = this.$store.getters.booking || {
        distance: '2.2 km',
        duration: '5 mins',
        originAddresses: 'Tartu Pickup',
        destinationAddresses: 'Tartu Destination'
      };
      let bookinglatlng = { "booking": {
        req_lat: this.$store.getters.pickup.lat,
        req_long: this.$store.getters.pickup.lng,
        dest_lat: this.$store.getters.destination.lat,
        dest_long: this.$store.getters.destination.lng,
        customer_name: this.user.fullname,
        customer_mobile_number: this.user.phone,
        ...bookingInfo
      }};
      this.$store.dispatch('bookTrip', bookinglatlng);
    },
    ratingChange(rating){
      console.log(rating)
    }
  }
};
</script>