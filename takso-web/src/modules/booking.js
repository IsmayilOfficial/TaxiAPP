import Vue from 'vue';

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const state = {
  driver: null,
  driverMatrix: null,
  booking: null,
  // default to Tartu
  pickup: { lat: 58.3780, lng: 26.7290 },
  destination: null,
  bookersLocation: null
};

const mutations = {
  'SET_BOOKING' (state, data) {
    state.booking = data
  },
  'SET_PICKUP' (state, data) {
    state.pickup = data
  },
  'SET_DESTINATION' (state, token) {
    state.destination = token
  },
  'SET_BOOKER_ADDRESS' (state, data) {
    state.bookersLocation = data
  },
  'SET_DRIVER' (state, data) {
    state.driver = data
  },
  'SET_DRIVER_MATRIX' (state, data) {
    state.driverMatrix = data
  }
};

const actions = {
  setBookTripData: ({ commit }, booking) => {
    commit('SET_BOOKING', booking)
  },
  clearBooking: ({ commit }) => {
    commit('SET_BOOKING', null);
    commit('SET_PICKUP', { lat: 58.3780, lng: 26.7290 });
    commit('SET_DESTINATION', null);
    commit('SET_BOOKER_ADDRESS', null);
    commit('SET_DRIVER', null);
    commit('SET_DRIVER_MATRIX', null);
  },
  setBookerAddress: ({ commit }, bookerLocation) => {
    commit('SET_BOOKER_ADDRESS', bookerLocation)
  },
  pickup: ({ commit }, pickup) => {
    commit('SET_PICKUP', pickup)
  },
  destination: ({ commit }, destination) => {
    commit('SET_DESTINATION', destination)
  },
  distanceMatrixCallBack: (response) => {
    if (response && response.destinationAddresses && response.destinationAddresses.length > 0 && response.rows && response.rows[0] && response.rows[0].elements[0] && response.rows[0].elements[0].duration) {
      mutations.SET_DRIVER_MATRIX(state, {
        destinationAddresses: response.destinationAddresses[0],
        originAddresses: response.originAddresses[0],
        distance: response.rows[0].elements[0].duration.text,
        ride_cost: state.driver && state.driver.ride_cost ? `€${Number(state.driver.ride_cost).toFixed(2)}` : ''
      });
    } else if (state.driver && state.driver.driver_lat_long && state.driver.driver_lat_long.coordinates) {
      const km = haversineKm(
        state.driver.driver_lat_long.coordinates[1],
        state.driver.driver_lat_long.coordinates[0],
        state.pickup.lat,
        state.pickup.lng
      );
      const mins = Math.max(1, Math.round((km / 35) * 60));
      mutations.SET_DRIVER_MATRIX(state, {
        destinationAddresses: (state.bookersLocation || 'Pickup location'),
        originAddresses: `${state.driver.driver_lat_long.coordinates[1].toFixed(4)}, ${state.driver.driver_lat_long.coordinates[0].toFixed(4)}`,
        distance: `${mins} mins`,
        ride_cost: state.driver.ride_cost != null ? `€${Number(state.driver.ride_cost).toFixed(2)}` : ''
      });
    } else {
      mutations.SET_DRIVER_MATRIX(state, {
        destinationAddresses: '..computing location..',
        originAddresses: '..computing location..',
        distance: '..computing time..',
        ride_cost: ''
      });
    }
  },
  bookTrip: ({ commit, dispatch }, bookingData) => {
    Vue.http.post('book_a_car', bookingData)
      .then(data => {
        commit('SET_DRIVER', data.body)
        if (data.body.message) {
          commit('SET_DRIVER_MATRIX', { message: data.body.message });
          return
        }
        if (data.body.average_rating != null) {
          commit('SET_RATING', data.body.average_rating);
        }

        if (typeof google !== 'undefined' && google.maps && google.maps.DistanceMatrixService) {
          try {
            var service = new google.maps.DistanceMatrixService();
            service.getDistanceMatrix({
              origins: [new google.maps.LatLng(data.body.driver_lat_long.coordinates[1], data.body.driver_lat_long.coordinates[0])],
              destinations: [new google.maps.LatLng(state.pickup.lat, state.pickup.lng)],
              travelMode: 'DRIVING'
            }, actions.distanceMatrixCallBack);
            return;
          } catch (e) {
            // fallback below
          }
        }
        actions.distanceMatrixCallBack(null);
      }, error => {
        commit('SET_ERROR', (error.body && error.body.message) || 'Booking failed');
      });
  }
};

const getters = {
  booking: state => {
    let booking = state.booking
    if (booking && booking.rows && booking.rows.length > 0 && booking.rows[0].elements && booking.rows[0].elements.length > 0 && booking.rows[0].elements[0].distance) {
      return {
        distance: booking.rows[0].elements[0].distance.text,
        duration: booking.rows[0].elements[0].duration.text,
        destinationAddresses: booking.destinationAddresses[0],
        originAddresses: booking.originAddresses[0]
      }
    } else {
      if (state.bookersLocation) {
        return {
          distance: 'computing...',
          duration: 'computing...',
          destinationAddresses: 'computing...',
          originAddresses: state.bookersLocation
        }
      }
      return null
    }
  },
  pickup: state => state.pickup,
  destination: state => state.destination,
  driver: state => state.driver,
  driverMatrix: state => state.driverMatrix
};

export default {
  state,
  mutations,
  actions,
  getters
};